import { BadRequestException, Body, Controller, Param, Patch, Post } from "@nestjs/common";
import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";
import { parse } from "../../common/pagination";

const alnum = (n: number) => randomBytes(n * 2).toString("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, n);

/** Yönetim ekranlarının yazma işlemleri. Gizli değerler (API anahtarı, webhook sırrı, geçici şifre) yalnızca bir kez döner. */
@Controller()
export class AdminWriteController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  // ── Kullanıcılar
  @Post("users") @RequirePerms("users.write")
  async createUser(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ email: z.string().email(), name: z.string().min(2), roleKey: z.string(), merchantId: z.string().optional() }), body);
    const role = await this.db.role.findUniqueOrThrow({ where: { key: p.roleKey } });
    const tempPassword = alnum(14);
    const u = await this.db.user.create({ data: { email: p.email, name: p.name, merchantId: p.merchantId, passwordHash: await bcrypt.hash(tempPassword, 10), roles: { create: { roleId: role.id } } } });
    await this.audit.log({ actorId: user.id, action: "user.create", entityType: "User", entityId: u.id, after: { email: p.email, role: p.roleKey } });
    return { id: u.id, tempPassword };
  }

  @Patch("users/:id") @RequirePerms("users.write")
  async updateUser(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ status: z.enum(["ACTIVE", "LOCKED", "DISABLED"]).optional(), roleKeys: z.array(z.string()).optional(), resetTotp: z.boolean().optional() }), body);
    if (id === user.id && p.status && p.status !== "ACTIVE") throw new BadRequestException("cannot_disable_self");
    await this.db.$transaction(async (tx) => {
      if (p.status) await tx.user.update({ where: { id }, data: { status: p.status } });
      if (p.resetTotp) await tx.user.update({ where: { id }, data: { totpSecret: null } });
      if (p.roleKeys) {
        const roles = await tx.role.findMany({ where: { key: { in: p.roleKeys } } });
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({ data: roles.map((r) => ({ userId: id, roleId: r.id })) });
      }
      if (p.status && p.status !== "ACTIVE") await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    await this.audit.log({ actorId: user.id, action: "user.update", entityType: "User", entityId: id, after: p });
    return { ok: true };
  }

  // ── API uygulamaları ve webhook uç noktaları
  @Post("integration/apps") @RequirePerms("integration.write")
  async createApp(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ merchantId: z.string(), name: z.string().min(2), ipAllowlist: z.array(z.string()).default([]) }), body);
    const prefix = alnum(8).toLowerCase().replace(/[^a-z0-9]/g, "x").padEnd(8, "x");
    const secret = alnum(40);
    const app = await this.db.apiApp.create({ data: { merchantId: p.merchantId, name: p.name, keyPrefix: prefix, keyHash: createHash("sha256").update(secret).digest("hex"), scopes: ["deposits", "withdrawals", "read"], ipAllowlist: p.ipAllowlist } });
    await this.audit.log({ actorId: user.id, action: "apiapp.create", entityType: "ApiApp", entityId: app.id, after: { name: p.name, merchantId: p.merchantId } });
    return { id: app.id, apiKey: `gp_${prefix}_${secret}` };
  }

  @Patch("integration/apps/:id") @RequirePerms("integration.write")
  async updateApp(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ active: z.boolean().optional(), ipAllowlist: z.array(z.string()).optional() }), body);
    const app = await this.db.apiApp.update({ where: { id }, data: p });
    await this.audit.log({ actorId: user.id, action: "apiapp.update", entityType: "ApiApp", entityId: id, after: p });
    return { id: app.id, active: app.active };
  }

  @Post("integration/apps/:id/webhooks") @RequirePerms("integration.write")
  async createWebhook(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ url: z.string().url().refine((u) => u.startsWith("https://") || /^http:\/\/(localhost|127\.0\.0\.1)/.test(u), "https_required"), events: z.array(z.string()).default(["*"]) }), body);
    const secret = `whsec_${alnum(32)}`;
    const ep = await this.db.webhookEndpoint.create({ data: { appId: id, url: p.url, events: p.events, secret } });
    await this.audit.log({ actorId: user.id, action: "webhook.create", entityType: "WebhookEndpoint", entityId: ep.id, after: { url: p.url } });
    return { id: ep.id, secret };
  }

  @Post("integration/webhook-endpoints") @RequirePerms("integration.write")
  createWebhookByBody(@Body() body: any, @CurrentUser() user: AuthUser) {
    const { appId, ...rest } = body ?? {};
    if (typeof appId !== "string") throw new BadRequestException("appId_required");
    return this.createWebhook(appId, rest, user);
  }

  @Patch("integration/webhook-endpoints/:id") @RequirePerms("integration.write")
  async toggleWebhook(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { active } = parse(z.object({ active: z.boolean() }), body);
    await this.db.webhookEndpoint.update({ where: { id }, data: { active } });
    await this.audit.log({ actorId: user.id, action: "webhook.toggle", entityType: "WebhookEndpoint", entityId: id, after: { active } });
    return { ok: true };
  }

  @Post("integration/webhooks/:deliveryId/retry") @RequirePerms("integration.write")
  async retry(@Param("deliveryId") id: string, @CurrentUser() user: AuthUser) {
    await this.db.webhookDelivery.update({ where: { id }, data: { attempts: 0, nextRetryAt: new Date() } });
    await this.audit.log({ actorId: user.id, action: "webhook.retry", entityType: "WebhookDelivery", entityId: id });
    return { ok: true };
  }

  @Patch("integration/jobs/:id") @RequirePerms("integration.write")
  async toggleJob(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { active } = parse(z.object({ active: z.boolean() }), body);
    await this.db.scheduledJob.update({ where: { id }, data: { active } });
    await this.audit.log({ actorId: user.id, action: "job.toggle", entityType: "ScheduledJob", entityId: id, after: { active } });
    return { ok: true };
  }

  // ── Kurallar
  @Patch("rules/risk/:id") @RequirePerms("risk.write")
  async updateRisk(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ active: z.boolean().optional(), score: z.number().int().min(0).max(100).optional(), action: z.enum(["ALLOWED", "REVIEW", "BLOCKED"]).optional(), expression: z.record(z.string(), z.any()).optional() }), body);
    const before = await this.db.riskRule.findUniqueOrThrow({ where: { id } });
    const after = await this.db.riskRule.update({ where: { id }, data: { ...p, expression: p.expression as any } });
    await this.audit.log({ actorId: user.id, action: "risk_rule.update", entityType: "RiskRule", entityId: id, before, after });
    return after;
  }

  @Post("rules/routing") @RequirePerms("risk.write")
  async createRouting(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ name: z.string().min(2), priority: z.coerce.number().int(), conditions: z.record(z.string(), z.any()).default({}), targets: z.array(z.object({ providerId: z.string(), weight: z.number().positive() })).min(1) }), body);
    const r = await this.db.routingRule.create({ data: { ...p, conditions: p.conditions as any } });
    await this.audit.log({ actorId: user.id, action: "routing_rule.create", entityType: "RoutingRule", entityId: r.id, after: p });
    return r;
  }

  @Patch("rules/routing/:id") @RequirePerms("risk.write")
  async updateRouting(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ active: z.boolean().optional(), priority: z.coerce.number().int().optional() }), body);
    const r = await this.db.routingRule.update({ where: { id }, data: p });
    await this.audit.log({ actorId: user.id, action: "routing_rule.update", entityType: "RoutingRule", entityId: id, after: p });
    return r;
  }

  @Post("rules/sanctions/screen") @RequirePerms("risk.read")
  async screen(@Body() body: unknown) {
    const { name } = parse(z.object({ name: z.string().min(2) }), body);
    const { RiskService } = await import("../../services/risk.service");
    return new RiskService(this.db).screen(name);
  }

  @Post("rules/sanctions/:id/review") @RequirePerms("sanctions.review")
  async review(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { decision } = parse(z.object({ decision: z.enum(["CONFIRMED", "FALSE_POSITIVE"]) }), body);
    const r = await this.db.screeningResult.update({ where: { id }, data: { decision, reviewedById: user.id } });
    if (r.transactionId && decision === "FALSE_POSITIVE") await this.db.transaction.update({ where: { id: r.transactionId }, data: { riskStatus: "ALLOWED" } });
    if (r.transactionId && decision === "CONFIRMED") await this.db.transaction.update({ where: { id: r.transactionId }, data: { riskStatus: "BLOCKED" } });
    await this.audit.log({ actorId: user.id, action: "sanctions.review", entityType: "ScreeningResult", entityId: id, after: { decision } });
    return r;
  }

  // ── Onay şemaları
  @Patch("approval-schemes/:id") @RequirePerms("settings.write")
  async updateScheme(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ requiredCount: z.number().int().min(1).max(5).optional(), thresholdAmt: z.number().nullable().optional(), active: z.boolean().optional() }), body);
    const before = await this.db.approvalScheme.findUniqueOrThrow({ where: { id } });
    const after = await this.db.approvalScheme.update({ where: { id }, data: p });
    await this.audit.log({ actorId: user.id, action: "approval_scheme.update", entityType: "ApprovalScheme", entityId: id, before, after });
    return after;
  }
}
