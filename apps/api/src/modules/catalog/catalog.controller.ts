import { Body, Controller, Get, NotFoundException, Param, Patch, Query } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";
import { pageSchema, paged, parse } from "../../common/pagination";

const search = pageSchema.extend({ q: z.string().optional() });
const ci = (q?: string) => (q ? { contains: q, mode: "insensitive" as const } : undefined);

/** Üye işyerleri, sağlayıcılar, hesaplar ve gruplar */
@Controller()
export class CatalogController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  @Get("merchants")
  @RequirePerms("merchants.read")
  async merchants(@Query() query: unknown) {
    const p = parse(search, query);
    const where = p.q ? { OR: [{ name: ci(p.q) }, { code: ci(p.q) }] } : {};
    const [items, total] = await Promise.all([
      this.db.merchant.findMany({ where, include: { group: true, _count: { select: { transactions: true, domains: true } } }, orderBy: { code: "asc" }, skip: (p.page - 1) * p.pageSize, take: p.pageSize }),
      this.db.merchant.count({ where }),
    ]);
    return paged(items, total, p.page, p.pageSize);
  }

  @Get("merchants/:id")
  @RequirePerms("merchants.read")
  async merchant(@Param("id") id: string) {
    const m = await this.db.merchant.findUnique({ where: { id }, include: { group: true, fees: true, domains: true, apiApps: { select: { id: true, name: true, keyPrefix: true, active: true } } } });
    if (!m) throw new NotFoundException();
    return m;
  }

  @Patch("merchants/:id")
  @RequirePerms("merchants.write")
  async updateMerchant(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const data = parse(z.object({ name: z.string().optional(), status: z.enum(["ACTIVE", "SUSPENDED", "CLOSED"]).optional(), kycStatus: z.enum(["PENDING", "IN_REVIEW", "VERIFIED", "REJECTED"]).optional(), groupId: z.string().nullable().optional() }), body);
    const before = await this.db.merchant.findUniqueOrThrow({ where: { id } });
    const after = await this.db.merchant.update({ where: { id }, data });
    await this.audit.log({ actorId: user.id, action: "merchant.update", entityType: "Merchant", entityId: id, before, after });
    return after;
  }

  @Get("merchant-fees")
  @RequirePerms("merchants.read")
  fees() {
    return this.db.merchantFee.findMany({ include: { merchant: { select: { code: true, name: true } } }, orderBy: [{ merchantId: "asc" }, { txType: "asc" }] });
  }

  @Get("merchant-domains")
  @RequirePerms("merchants.read")
  domains() {
    return this.db.merchantDomain.findMany({ include: { merchant: { select: { code: true, name: true } } } });
  }

  @Get("merchant-groups")
  @RequirePerms("merchants.read")
  merchantGroups() { return this.db.merchantGroup.findMany({ orderBy: { name: "asc" } }); }

  @Get("provider-groups")
  @RequirePerms("providers.read")
  providerGroups() { return this.db.providerGroup.findMany({ orderBy: { name: "asc" } }); }

  @Get("providers")
  @RequirePerms("providers.read")
  providers(@Query("q") q?: string) {
    return this.db.provider.findMany({ where: q ? { OR: [{ name: ci(q) }, { code: ci(q) }] } : {}, include: { rail: true, _count: { select: { accounts: true, transactions: true } } }, orderBy: { code: "asc" } });
  }

  @Get("providers/:id")
  @RequirePerms("providers.read")
  async provider(@Param("id") id: string) {
    const p = await this.db.provider.findUnique({ where: { id }, include: { rail: true, connections: { select: { id: true, name: true, baseUrl: true, active: true, lastHealthAt: true, lastHealthOk: true } }, accounts: { include: { bank: true } }, collaterals: true, contacts: true } });
    if (!p) throw new NotFoundException();
    return p;
  }

  @Get("provider-connections")
  @RequirePerms("providers.read")
  connections() {
    // kimlik bilgileri asla döndürülmez
    return this.db.providerConnection.findMany({ select: { id: true, name: true, baseUrl: true, active: true, lastHealthAt: true, lastHealthOk: true, provider: { select: { code: true, name: true } } } });
  }

  @Get("provider-accounts")
  @RequirePerms("providers.read")
  accounts(@Query("providerId") providerId?: string) {
    return this.db.providerAccount.findMany({ where: providerId ? { providerId } : {}, include: { bank: true, provider: { select: { code: true, name: true } } }, orderBy: { holderName: "asc" } });
  }

  @Get("collaterals")
  @RequirePerms("providers.read")
  collaterals() { return this.db.collateral.findMany({ include: { provider: { select: { code: true, name: true } } }, orderBy: { createdAt: "desc" } }); }

  @Get("provider-withdrawal-requests")
  @RequirePerms("providers.read")
  providerWithdrawals() { return this.db.providerWithdrawalRequest.findMany({ include: { provider: { select: { code: true, name: true } } }, orderBy: { createdAt: "desc" } }); }

  @Get("provider-contacts")
  @RequirePerms("providers.read")
  contacts() { return this.db.providerContact.findMany({ include: { provider: { select: { code: true, name: true } } } }); }

  @Get("payment-rails")
  @RequirePerms("providers.read")
  rails() { return this.db.paymentRail.findMany({ include: { _count: { select: { providers: true } } } }); }

  @Get("gateway-logs")
  @RequirePerms("providers.read")
  async gatewayLogs(@Query() query: unknown) {
    const p = parse(pageSchema.extend({ providerId: z.string().optional() }), query);
    const where = p.providerId ? { providerId: p.providerId } : {};
    const [items, total] = await Promise.all([
      this.db.gatewayLog.findMany({ where, orderBy: { id: "desc" }, skip: (p.page - 1) * p.pageSize, take: p.pageSize, include: { provider: { select: { code: true } } } }),
      this.db.gatewayLog.count({ where }),
    ]);
    return paged(items, total, p.page, p.pageSize);
  }
}
