import { Body, Controller, Get, Post, Req, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, Public } from "../../common/auth";
import { parse } from "../../common/pagination";
import { decrypt, encrypt, newTotpSecret, otpauthUrl, verifyTotp } from "../../common/totp";

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1), totp: z.string().regex(/^\d{6}$/).optional() });

@Controller("auth")
export class AuthController {
  constructor(private readonly db: PrismaService, private readonly jwt: JwtService, private readonly audit: AuditService) {}

  @Public()
  @Post("login")
  async login(@Body() body: unknown, @Req() req: any) {
    const { email, password, totp } = parse(loginSchema, body);
    const user = await this.db.user.findUnique({
      where: { email },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!user || user.status !== "ACTIVE" || !(await bcrypt.compare(password, user.passwordHash))) {
      await this.audit.log({ action: "auth.login_failed", entityType: "User", entityId: user?.id, after: { email }, ip: req.ip });
      throw new UnauthorizedException("invalid_credentials");
    }
    // İki adımlı doğrulama etkinse 6 haneli kod zorunlu
    if (user.totpSecret?.startsWith("on:")) {
      if (!totp) throw new UnauthorizedException("totp_required");
      if (!verifyTotp(decrypt(user.totpSecret.slice(3)), totp)) {
        await this.audit.log({ actorId: user.id, action: "auth.totp_failed", entityType: "User", entityId: user.id, ip: req.ip });
        throw new UnauthorizedException("invalid_totp");
      }
    }
    const permissions = [...new Set(user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key)))];
    const payload: AuthUser = { id: user.id, email: user.email, name: user.name, permissions, merchantId: user.merchantId };
    await this.db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({ actorId: user.id, action: "auth.login", entityType: "User", entityId: user.id, ip: req.ip });
    return { token: this.jwt.sign(payload), user: { ...payload, roles: user.roles.map((r) => r.role.key), locale: user.locale } };
  }

  @Get("me")
  async me(@CurrentUser() user: AuthUser) {
    const u = await this.db.user.findUnique({ where: { id: user.id }, select: { totpSecret: true } });
    return { ...user, totpEnabled: !!u?.totpSecret?.startsWith("on:") };
  }

  /** 2FA kurulumu: yeni sır üretir (henüz etkin değil), otpauth adresini döner */
  @Post("2fa/setup")
  async setup2fa(@CurrentUser() user: AuthUser) {
    const secret = newTotpSecret();
    await this.db.user.update({ where: { id: user.id }, data: { totpSecret: `pending:${encrypt(secret)}` } });
    return { secret, otpauth: otpauthUrl(secret, user.email) };
  }

  @Post("2fa/enable")
  async enable2fa(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const { code } = parse(z.object({ code: z.string().regex(/^\d{6}$/) }), body);
    const u = await this.db.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!u.totpSecret?.startsWith("pending:") || !verifyTotp(decrypt(u.totpSecret.slice(8)), code)) throw new UnauthorizedException("invalid_totp");
    await this.db.user.update({ where: { id: user.id }, data: { totpSecret: `on:${u.totpSecret.slice(8)}` } });
    await this.audit.log({ actorId: user.id, action: "auth.2fa_enabled", entityType: "User", entityId: user.id });
    return { enabled: true };
  }
}
