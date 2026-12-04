import { Body, Controller, Get, Param, Put, Query } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";
import { pageSchema, paged, parse } from "../../common/pagination";

/** Kullanıcılar, denetim, referans verileri, kurallar, entegrasyon ve ayarlar */
@Controller()
export class AdminController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  // ── Kullanıcılar ve erişim
  @Get("users") @RequirePerms("users.read")
  users() { return this.db.user.findMany({ select: { id: true, email: true, name: true, status: true, lastLoginAt: true, createdAt: true, roles: { select: { role: { select: { key: true, name: true } } } } }, orderBy: { name: "asc" } }); }

  @Get("roles") @RequirePerms("users.read")
  roles() { return this.db.role.findMany({ include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } } }); }

  @Get("permissions") @RequirePerms("users.read")
  permissions() { return this.db.permission.findMany({ orderBy: [{ group: "asc" }, { key: "asc" }] }); }

  @Get("user-activity") @RequirePerms("users.read")
  activity() { return this.db.userActivity.findMany({ take: 200, orderBy: { id: "desc" }, include: { user: { select: { name: true } } } }); }

  @Get("audit-logs") @RequirePerms("audit.read")
  async auditLogs(@Query() query: unknown) {
    const p = parse(pageSchema.extend({ entityType: z.string().optional(), action: z.string().optional() }), query);
    const where = { entityType: p.entityType, action: p.action ? { startsWith: p.action } : undefined };
    const [items, total] = await Promise.all([
      this.db.auditLog.findMany({ where, orderBy: { id: "desc" }, skip: (p.page - 1) * p.pageSize, take: p.pageSize, include: { actor: { select: { name: true, email: true } } } }),
      this.db.auditLog.count({ where }),
    ]);
    return paged(items, total, p.page, p.pageSize);
  }

  // ── Referans verileri
  @Get("reference/overview") @RequirePerms("reference.read")
  async refOverview() {
    const [banks, branches, bins, ibanRules, fx, holidays, countries] = await Promise.all([
      this.db.bank.count(), this.db.bankBranch.count(), this.db.cardBin.count(), this.db.ibanRule.count(), this.db.fxRate.count(), this.db.holiday.count(), this.db.country.count(),
    ]);
    return { banks, branches, bins, ibanRules, fx, holidays, countries };
  }
  @Get("reference/banks") @RequirePerms("reference.read")
  banks() { return this.db.bank.findMany({ include: { branches: true }, orderBy: { code: "asc" } }); }
  @Get("reference/bins") @RequirePerms("reference.read")
  bins() { return this.db.cardBin.findMany(); }
  @Get("reference/iban-rules") @RequirePerms("reference.read")
  ibanRules() { return this.db.ibanRule.findMany(); }
  @Get("reference/fx") @RequirePerms("reference.read")
  fx() { return this.db.fxRate.findMany({ orderBy: { asOf: "desc" }, take: 200 }); }
  @Get("reference/holidays") @RequirePerms("reference.read")
  holidays() { return this.db.holiday.findMany({ orderBy: { date: "asc" } }); }
  @Get("reference/countries") @RequirePerms("reference.read")
  countries() { return this.db.country.findMany({ orderBy: { name: "asc" } }); }

  // ── Kurallar ve risk
  @Get("rules/routing") @RequirePerms("risk.read")
  routing() { return this.db.routingRule.findMany({ orderBy: { priority: "asc" } }); }
  @Get("rules/risk") @RequirePerms("risk.read")
  risk() { return this.db.riskRule.findMany({ orderBy: { key: "asc" } }); }
  @Get("rules/sanctions") @RequirePerms("risk.read")
  sanctions() { return this.db.screeningResult.findMany({ orderBy: { createdAt: "desc" }, take: 200 }); }
  @Get("rules/sanctions-lists") @RequirePerms("risk.read")
  sanctionLists() { return this.db.sanctionsList.findMany({ include: { _count: { select: { entries: true } } } }); }

  // ── Entegrasyon ve sistem
  @Get("integration/apps") @RequirePerms("integration.read")
  apps() { return this.db.apiApp.findMany({ select: { id: true, name: true, keyPrefix: true, scopes: true, ipAllowlist: true, active: true, lastUsedAt: true, merchant: { select: { code: true, name: true } } } }); }
  @Get("integration/webhook-endpoints") @RequirePerms("integration.read")
  endpoints() { return this.db.webhookEndpoint.findMany({ select: { id: true, url: true, events: true, active: true, app: { select: { name: true, merchant: { select: { name: true } } } }, _count: { select: { deliveries: true } } } }); }
  @Get("rules/screenings") @RequirePerms("risk.read")
  screenings() { return this.db.screeningResult.findMany({ orderBy: [{ score: "desc" }, { createdAt: "desc" }], take: 300 }); }
  @Get("integration/requests") @RequirePerms("integration.read")
  requests() { return this.db.apiRequestLog.findMany({ take: 200, orderBy: { id: "desc" } }); }
  @Get("integration/webhooks/failed") @RequirePerms("integration.read")
  failedWebhooks() { return this.db.webhookDelivery.findMany({ where: { deliveredAt: null }, include: { endpoint: { select: { url: true } } }, orderBy: { createdAt: "desc" }, take: 200 }); }
  @Get("integration/notifications") @RequirePerms("integration.read")
  notifications(@Query("channel") channel?: string) { return this.db.notificationLog.findMany({ where: { channel }, take: 200, orderBy: { createdAt: "desc" } }); }
  @Get("integration/file-scans") @RequirePerms("integration.read")
  fileScans() { return this.db.fileScan.findMany({ take: 200, orderBy: { createdAt: "desc" } }); }
  @Get("integration/jobs") @RequirePerms("integration.read")
  jobs() { return this.db.scheduledJob.findMany({ orderBy: { key: "asc" } }); }

  // ── Ayarlar
  @Get("settings") @RequirePerms("settings.read")
  settings(@Query("group") group?: string) { return this.db.setting.findMany({ where: { group }, orderBy: { key: "asc" } }); }

  @Put("settings/:key") @RequirePerms("settings.write")
  async setSetting(@Param("key") key: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { value } = parse(z.object({ value: z.any() }), body);
    const before = await this.db.setting.findUniqueOrThrow({ where: { key } });
    const after = await this.db.setting.update({ where: { key }, data: { value, updatedBy: user.id } });
    await this.audit.log({ actorId: user.id, action: "setting.update", entityType: "Setting", entityId: key, before: before.value, after: value });
    return after;
  }

  @Get("approval-schemes") @RequirePerms("settings.read")
  schemes() { return this.db.approvalScheme.findMany(); }
}
