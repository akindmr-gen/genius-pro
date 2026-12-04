import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { createHash, timingSafeEqual } from "crypto";
import { PrismaService } from "../../common/prisma.service";

/** Üye işyeri API kimlik doğrulaması: "Authorization: Bearer gp_<prefix>_<secret>"; IP izin listesi ve kapsam kontrolü */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly db: PrismaService) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const m = /^Bearer gp_([a-z0-9]{8})_([A-Za-z0-9]{32,})$/.exec(req.headers.authorization ?? "");
    if (!m) throw new UnauthorizedException("invalid_api_key");
    const app = await this.db.apiApp.findUnique({ where: { keyPrefix: m[1] }, include: { merchant: true } });
    const hash = createHash("sha256").update(m[2]).digest();
    if (!app || !app.active || !app.merchant || !timingSafeEqual(hash, Buffer.from(app.keyHash, "hex"))) throw new UnauthorizedException("invalid_api_key");
    if (app.ipAllowlist.length && !app.ipAllowlist.includes(req.ip)) throw new ForbiddenException("ip_not_allowed");
    if (app.merchant.status !== "ACTIVE") throw new ForbiddenException("merchant_inactive");
    req.apiApp = app;
    const started = Date.now();
    req.res.on("finish", () => {
      this.db.apiRequestLog.create({ data: { appId: app.id, method: req.method, path: req.originalUrl.split("?")[0], statusCode: req.res.statusCode, durationMs: Date.now() - started, ip: req.ip } }).catch(() => undefined);
      this.db.apiApp.update({ where: { id: app.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
    });
    return true;
  }
}
