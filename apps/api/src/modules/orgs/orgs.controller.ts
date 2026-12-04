import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Post, Req } from "@nestjs/common";
import { Prisma } from "@gp/db";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";

const kindOf = (req: any): Kind => (String(req.path).includes("/providers/") ? "providers" : "merchants");
function need(user: AuthUser, kind: Kind, op: "read" | "write") {
  if (!user.permissions.includes(`${kind}.${op}`)) throw new ForbiddenException("missing_permission");
}
import { parse } from "../../common/pagination";

type Kind = "merchants" | "providers";
const OWNER: Record<Kind, "MERCHANT" | "PROVIDER"> = { merchants: "MERCHANT", providers: "PROVIDER" };
const ENTITY: Record<Kind, "Merchant" | "Provider"> = { merchants: "Merchant", providers: "Provider" };

const statusSchema = z.object({ status: z.enum(["ACTIVE", "SUSPENDED", "CLOSED"]), reason: z.string().min(3) });
const kycSchema = z.object({ kycStatus: z.enum(["PENDING", "IN_REVIEW", "VERIFIED", "REJECTED"]), note: z.string().optional() });
const profileSchema = z.object({ name: z.string().min(1).optional(), legalName: z.string().nullable().optional(), taxNo: z.string().nullable().optional(), countryCode: z.string().length(2).optional() });

/** Üye işyeri ve sağlayıcı detay sayfaları için ortak özet ve yaşam döngüsü işlemleri */
@Controller()
export class OrgsController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  private async load(kind: Kind, id: string) {
    const org = kind === "merchants"
      ? await this.db.merchant.findUnique({ where: { id }, include: { group: true, fees: true, domains: true } })
      : await this.db.provider.findUnique({ where: { id }, include: { rail: true, groups: { include: { group: true } }, collaterals: true, accounts: { include: { bank: true } } } });
    if (!org) throw new NotFoundException();
    return org;
  }

  @Get(["merchants/:id/summary", "providers/:id/summary"])
  async summary(@Req() req: any, @Param("id") id: string, @CurrentUser() user: AuthUser) {
    const kind = kindOf(req); need(user, kind, "read");
    const org = await this.load(kind, id);
    const col = kind === "merchants" ? Prisma.sql`"merchantId"` : Prisma.sql`"providerId"`;
    const since7 = new Date(Date.now() - 7 * 86400_000);
    const since30 = new Date(Date.now() - 30 * 86400_000);
    const [last7] = await this.db.$queryRaw<any[]>`
      SELECT COUNT(*) FILTER (WHERE type='DEPOSIT')::int AS deposits, COUNT(*) FILTER (WHERE type='WITHDRAWAL')::int AS withdrawals,
             COUNT(*) FILTER (WHERE status='SUCCEEDED')::int AS succeeded,
             COALESCE(SUM(amount) FILTER (WHERE status='SUCCEEDED' AND type='DEPOSIT'),0)::text AS deposit_amount,
             COALESCE(SUM(amount) FILTER (WHERE status='SUCCEEDED' AND type='WITHDRAWAL'),0)::text AS withdrawal_amount
      FROM "Transaction" WHERE ${col} = ${id} AND "createdAt" >= ${since7}`;
    const daily = await this.db.$queryRaw<any[]>`
      SELECT date_trunc('day', "createdAt" AT TIME ZONE 'Europe/Istanbul') AS day, COUNT(*)::int AS count
      FROM "Transaction" WHERE ${col} = ${id} AND "createdAt" >= ${since30} GROUP BY 1 ORDER BY 1`;
    const balances = await this.db.$queryRaw<any[]>`
      SELECT b.code, b.currency, a.type, b.balance::text AS balance, b.held::text AS held
      FROM "LedgerBalance" b JOIN "LedgerAccount" a ON a.id = b."accountId" WHERE b."ownerType" = ${OWNER[kind]} AND b."ownerId" = ${id}`;
    const inFlight = await this.db.transaction.groupBy({ by: ["currency"], where: { [kind === "merchants" ? "merchantId" : "providerId"]: id, type: "WITHDRAWAL", status: { in: ["PENDING", "PROCESSING", "AWAITING_PROOF", "UNKNOWN"] } }, _sum: { amount: true } });
    const openRequests = await this.db.approvalRequest.findMany({ where: { entityType: ENTITY[kind], entityId: id, status: "PENDING" }, include: { scheme: true, requestedBy: { select: { name: true } } } });
    const changes = await this.db.auditLog.findMany({ where: { entityType: ENTITY[kind], entityId: id }, orderBy: { id: "desc" }, take: 20, include: { actor: { select: { name: true } } } });
    return {
      org, last7, daily, openRequests, changes,
      balances: balances.map((b) => {
        const sign = b.type === "ASSET" ? 1 : -1;
        const bal = new Prisma.Decimal(b.balance).mul(sign);
        const inflight = inFlight.find((x) => x.currency === b.currency)?._sum.amount ?? new Prisma.Decimal(0);
        return { currency: b.currency, code: b.code, balance: bal.toFixed(2), held: new Prisma.Decimal(b.held).toFixed(2), inWithdrawal: inflight.toFixed(2), available: bal.sub(b.held).sub(inflight).toFixed(2) };
      }),
    };
  }

  /** Askıya alma / kapatma / yeniden aktifleştirme: kapatma geri alınamaz, onaya düşer */
  @Post(["merchants/:id/status", "providers/:id/status"])
  async setStatus(@Req() req: any, @Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const kind = kindOf(req); need(user, kind, "write");
    const { status, reason } = parse(statusSchema, body);
    const org = await this.load(kind, id);
    if (org.status === "CLOSED") throw new BadRequestException("already_closed");
    if (status === "CLOSED") {
      const scheme = await this.db.approvalScheme.upsert({ where: { key: "org.close" }, update: {}, create: { key: "org.close", name: "Kapatma", requiredCount: 1, roleKeys: ["super_admin"] } });
      const req = await this.db.approvalRequest.create({ data: { schemeId: scheme.id, entityType: ENTITY[kind], entityId: id, payload: { action: "close", reason }, requestedById: user.id } });
      await this.audit.log({ actorId: user.id, action: `${kind}.close.request`, entityType: ENTITY[kind], entityId: id, after: { reason } });
      return { pendingApproval: req.id };
    }
    const updated = kind === "merchants" ? await this.db.merchant.update({ where: { id }, data: { status } }) : await this.db.provider.update({ where: { id }, data: { status } });
    await this.audit.log({ actorId: user.id, action: `${kind}.status`, entityType: ENTITY[kind], entityId: id, before: { status: org.status }, after: { status, reason } });
    return updated;
  }

  @Post("merchants/:id/kyc")
  @RequirePerms("merchants.write")
  async kyc(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { kycStatus, note } = parse(kycSchema, body);
    const before = await this.db.merchant.findUniqueOrThrow({ where: { id } });
    const after = await this.db.merchant.update({ where: { id }, data: { kycStatus } });
    await this.audit.log({ actorId: user.id, action: "merchants.kyc", entityType: "Merchant", entityId: id, before: { kycStatus: before.kycStatus }, after: { kycStatus, note } });
    return after;
  }

  @Patch(["merchants/:id/profile", "providers/:id/profile"])
  async profile(@Req() req: any, @Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const kind = kindOf(req); need(user, kind, "write");
    const data = parse(profileSchema, body);
    const before = await this.load(kind, id);
    const after = kind === "merchants"
      ? await this.db.merchant.update({ where: { id }, data })
      : await this.db.provider.update({ where: { id }, data: { name: data.name } });
    await this.audit.log({ actorId: user.id, action: `${kind}.profile`, entityType: ENTITY[kind], entityId: id, before, after });
    return after;
  }
}
