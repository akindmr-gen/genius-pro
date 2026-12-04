import { Body, Controller, Get, Post, Req, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, Public } from "../../common/auth";
import { parse } from "../../common/pagination";

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

@Controller("auth")
export class AuthController {
  constructor(private readonly db: PrismaService, private readonly jwt: JwtService, private readonly audit: AuditService) {}

  @Public()
  @Post("login")
  async login(@Body() body: unknown, @Req() req: any) {
    const { email, password } = parse(loginSchema, body);
    const user = await this.db.user.findUnique({
      where: { email },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!user || user.status !== "ACTIVE" || !(await bcrypt.compare(password, user.passwordHash))) {
      await this.audit.log({ action: "auth.login_failed", entityType: "User", entityId: user?.id, after: { email }, ip: req.ip });
      throw new UnauthorizedException("invalid_credentials");
    }
    // TODO(faz-1b): TOTP 2FA doğrulaması (user.totpSecret varsa)
    const permissions = [...new Set(user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key)))];
    const payload: AuthUser = { id: user.id, email: user.email, name: user.name, permissions, merchantId: user.merchantId };
    await this.db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({ actorId: user.id, action: "auth.login", entityType: "User", entityId: user.id, ip: req.ip });
    return { token: this.jwt.sign(payload), user: { ...payload, roles: user.roles.map((r) => r.role.key), locale: user.locale } };
  }

  @Get("me")
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}
