import { BadRequestException, Body, Controller, Get, Post, Query } from "@nestjs/common";
import { Prisma, accountCodes } from "@gp/db";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";
import { pageSchema, paged, parse } from "../../common/pagination";

const SIGN: Record<string, number> = { ASSET: 1, EXPENSE: 1, LIABILITY: -1, REVENUE: -1, EQUITY: -1 };

@Controller("finance")
export class FinanceController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  /** Kullanıcıya gösterilen (doğal işaretli) bakiye ve kullanılabilir tutar */
  async balanceOf(code: string) {
    const [r] = await this.db.$queryRaw<any[]>`SELECT b.balance, b.held, a.type FROM "LedgerBalance" b JOIN "LedgerAccount" a ON a.id = b."accountId" WHERE b.code = ${code}`;
    if (!r) throw new BadRequestException(`unknown_account_${code}`);
    const bal = new Prisma.Decimal(r.balance).mul(SIGN[r.type]);
    return { balance: bal, available: bal.sub(r.held) };
  }

  private async approval(key: string, name: string, entityType: string, entityId: string, payload: any, user: AuthUser, requiredCount = 1) {
    const scheme = await this.db.approvalScheme.upsert({ where: { key }, update: {}, create: { key, name, requiredCount, roleKeys: ["finance", "super_admin"] } });
    return this.db.approvalRequest.create({ data: { schemeId: scheme.id, entityType, entityId, payload, requestedById: user.id } });
  }

  @Get("balances")
  @RequirePerms("finance.read")
  async balances() {
    const rows = await this.db.$queryRaw<any[]>`
      SELECT b.*, a.name, a.type FROM "LedgerBalance" b JOIN "LedgerAccount" a ON a.id = b."accountId" ORDER BY b.code`;
    return rows.map((r) => {
      const balance = new Prisma.Decimal(r.balance).mul(SIGN[r.type]);
      const held = new Prisma.Decimal(r.held);
      return { ...r, balance: balance.toFixed(2), held: held.toFixed(2), available: balance.sub(held).toFixed(2) };
    });
  }

  @Get("accounts")
  @RequirePerms("finance.read")
  accounts() { return this.db.ledgerAccount.findMany({ select: { code: true, name: true, type: true, currency: true }, orderBy: { code: "asc" } }); }

  @Get("journal")
  @RequirePerms("finance.read")
  async journal(@Query() query: unknown) {
    const p = parse(pageSchema.extend({ kind: z.string().optional(), accountCode: z.string().optional() }), query);
    const where: Prisma.JournalEntryWhereInput = {};
    if (p.kind) where.kind = p.kind;
    if (p.accountCode) where.postings = { some: { account: { code: p.accountCode } } };
    const [items, total] = await Promise.all([
      this.db.journalEntry.findMany({ where, orderBy: { createdAt: "desc" }, skip: (p.page - 1) * p.pageSize, take: p.pageSize,
        include: { postings: { include: { account: { select: { code: true, name: true } } } }, transaction: { select: { number: true, type: true } } } }),
      this.db.journalEntry.count({ where }),
    ]);
    return paged(items, total, p.page, p.pageSize);
  }

  @Get("holds")
  @RequirePerms("finance.read")
  holds() { return this.db.balanceHold.findMany({ include: { account: { select: { code: true, name: true } } }, orderBy: { createdAt: "desc" } }); }

  @Post("holds")
  @RequirePerms("finance.adjust")
  async hold(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ accountCode: z.string(), amount: z.coerce.number().positive(), reason: z.string().min(5) }), body);
    const acc = await this.db.ledgerAccount.findUniqueOrThrow({ where: { code: p.accountCode } });
    const h = await this.db.balanceHold.create({ data: { accountId: acc.id, amount: new Prisma.Decimal(p.amount), reason: p.reason } });
    await this.audit.log({ actorId: user.id, action: "finance.hold", entityType: "BalanceHold", entityId: h.id, after: p });
    return h;
  }

  @Post("holds/release")
  @RequirePerms("finance.adjust")
  async release(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { id } = parse(z.object({ id: z.string() }), body);
    const h = await this.db.balanceHold.update({ where: { id }, data: { releasedAt: new Date() } });
    await this.audit.log({ actorId: user.id, action: "finance.hold.release", entityType: "BalanceHold", entityId: id });
    return h;
  }

  // ── Bakiye transferleri (onaylı)
  @Get("transfers")
  @RequirePerms("finance.read")
  async transfers() {
    const [entries, pending] = await Promise.all([
      this.db.journalEntry.findMany({ where: { kind: "TRANSFER" }, orderBy: { createdAt: "desc" }, take: 200, include: { postings: { include: { account: { select: { code: true } } } } } }),
      this.db.approvalRequest.findMany({ where: { entityType: "Transfer" }, orderBy: { createdAt: "desc" }, take: 200, include: { requestedBy: { select: { name: true } } } }),
    ]);
    return { entries, requests: pending };
  }

  @Post("transfers")
  @RequirePerms("finance.transfer")
  async transfer(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ fromCode: z.string(), toCode: z.string(), amount: z.coerce.number().positive(), currency: z.string().length(3), description: z.string().min(3) }), body);
    if (p.fromCode === p.toCode) throw new BadRequestException("same_account");
    const accs = await this.db.ledgerAccount.findMany({ where: { code: { in: [p.fromCode, p.toCode] } } });
    if (accs.length !== 2 || accs[0].type !== accs[1].type || accs.some((a) => a.currency !== p.currency)) throw new BadRequestException("accounts_must_share_type_and_currency");
    const from = await this.balanceOf(p.fromCode);
    if (from.available.lt(p.amount)) throw new BadRequestException("insufficient_available_balance");
    const req = await this.approval("finance.transfer", "Bakiye transferi", "Transfer", "new", { ...p, sign: SIGN[accs[0].type] }, user);
    await this.audit.log({ actorId: user.id, action: "finance.transfer.request", entityType: "ApprovalRequest", entityId: req.id, after: p });
    return { pendingApproval: req.id };
  }

  // ── Düzeltmeler (her zaman dört göz)
  @Get("adjustments")
  @RequirePerms("finance.read")
  adjustments() {
    return this.db.approvalRequest.findMany({ where: { entityType: "Adjustment" }, orderBy: { createdAt: "desc" }, include: { requestedBy: { select: { name: true } }, decisions: { include: { user: { select: { name: true } } } } } });
  }

  @Post("adjustments")
  @RequirePerms("finance.adjust")
  async adjust(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ accountCode: z.string(), counterCode: z.string(), amount: z.coerce.number(), currency: z.string().length(3), reason: z.string().min(5) }), body);
    await Promise.all([this.balanceOf(p.accountCode), this.balanceOf(p.counterCode)]);
    const req = await this.approval("finance.adjustment", "Bakiye düzeltmesi", "Adjustment", "new", p, user, 2);
    await this.audit.log({ actorId: user.id, action: "finance.adjustment.request", entityType: "ApprovalRequest", entityId: req.id, after: p });
    return req;
  }

  // ── Tahsilat çekimleri: üye işyeri bakiyesinin kendi hesabına ödenmesi
  @Get("collection-payouts")
  @RequirePerms("finance.read")
  async collectionPayouts() {
    const rows = await this.db.collectionPayout.findMany({ orderBy: { createdAt: "desc" } });
    const [ms, ps] = await Promise.all([this.db.merchant.findMany({ select: { id: true, name: true, code: true } }), this.db.provider.findMany({ select: { id: true, name: true } })]);
    return rows.map((r) => ({ ...r, merchant: ms.find((m) => m.id === r.merchantId), provider: ps.find((p) => p.id === r.providerId) }));
  }

  @Post("collection-payouts")
  @RequirePerms("finance.settle")
  async createCollectionPayout(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ merchantId: z.string(), providerId: z.string(), amount: z.coerce.number().positive(), currency: z.string().length(3).default("TRY"), toIban: z.string().regex(/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/), note: z.string().optional() }), body);
    const m = await this.db.merchant.findUniqueOrThrow({ where: { id: p.merchantId } });
    if (m.status !== "ACTIVE" || m.kycStatus !== "VERIFIED") throw new BadRequestException("merchant_not_active_or_kyc");
    const bal = await this.balanceOf(accountCodes.merchant(m.code, p.currency));
    if (bal.available.lt(p.amount)) throw new BadRequestException("insufficient_available_balance");
    const row = await this.db.collectionPayout.create({ data: { ...p, amount: new Prisma.Decimal(p.amount), requestedById: user.id } });
    const req = await this.approval("finance.collection_payout", "Tahsilat çekimi", "CollectionPayout", row.id, { ...p, merchant: m.name }, user);
    await this.db.collectionPayout.update({ where: { id: row.id }, data: { approvalId: req.id } });
    await this.audit.log({ actorId: user.id, action: "finance.collection_payout.request", entityType: "CollectionPayout", entityId: row.id, after: p });
    return { id: row.id, pendingApproval: req.id };
  }

  // ── Komisyon tahsilatı: sağlayıcıdaki komisyonun platform hesabına alınması
  @Get("commission-collections")
  @RequirePerms("finance.read")
  async commissionCollections() {
    const [rows, providers, fees] = await Promise.all([
      this.db.commissionCollection.findMany({ orderBy: { createdAt: "desc" } }),
      this.db.provider.findMany({ select: { id: true, name: true, code: true } }),
      this.db.$queryRaw<any[]>`
        SELECT t."providerId", t.currency, SUM(t."feeAmount")::text AS earned FROM "Transaction" t WHERE t.status = 'SUCCEEDED' GROUP BY 1, 2`,
    ]);
    const collected = await this.db.commissionCollection.groupBy({ by: ["providerId", "currency"], where: { status: { in: ["PENDING", "APPROVED"] } }, _sum: { amount: true } });
    const summary = fees.map((f) => {
      const c = collected.find((x) => x.providerId === f.providerId && x.currency === f.currency)?._sum.amount ?? new Prisma.Decimal(0);
      return { provider: providers.find((p) => p.id === f.providerId), currency: f.currency, earned: new Prisma.Decimal(f.earned).toFixed(2), collected: c.toFixed(2), uncollected: new Prisma.Decimal(f.earned).sub(c).toFixed(2) };
    });
    return { summary, rows: rows.map((r) => ({ ...r, provider: providers.find((p) => p.id === r.providerId) })) };
  }

  @Post("commission-collections")
  @RequirePerms("finance.settle")
  async createCommissionCollection(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ providerId: z.string(), amount: z.coerce.number().positive(), currency: z.string().length(3).default("TRY"), note: z.string().optional() }), body);
    const prov = await this.db.provider.findUniqueOrThrow({ where: { id: p.providerId } });
    const bal = await this.balanceOf(accountCodes.provider(prov.code, p.currency));
    if (bal.available.lt(p.amount)) throw new BadRequestException("insufficient_provider_cash");
    const row = await this.db.commissionCollection.create({ data: { ...p, amount: new Prisma.Decimal(p.amount), requestedById: user.id } });
    const req = await this.approval("finance.commission_collection", "Komisyon tahsilatı", "CommissionCollection", row.id, { ...p, provider: prov.name }, user);
    await this.db.commissionCollection.update({ where: { id: row.id }, data: { approvalId: req.id } });
    await this.audit.log({ actorId: user.id, action: "finance.commission_collection.request", entityType: "CommissionCollection", entityId: row.id, after: p });
    return { id: row.id, pendingApproval: req.id };
  }

  // ── Hesaplaşmalar: dönemsel üye işyeri ekstresi (defterden hesaplanır, onayla kesinleşir)
  @Get("settlements")
  @RequirePerms("finance.read")
  async settlements() {
    const rows = await this.db.settlement.findMany({ orderBy: { createdAt: "desc" } });
    const ms = await this.db.merchant.findMany({ select: { id: true, name: true, code: true } });
    return rows.map((r) => ({ ...r, owner: ms.find((m) => m.id === r.ownerId) }));
  }

  @Post("settlements")
  @RequirePerms("finance.settle")
  async createSettlement(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ merchantId: z.string(), periodStart: z.coerce.date(), periodEnd: z.coerce.date(), currency: z.string().length(3).default("TRY") }), body);
    if (p.periodEnd <= p.periodStart) throw new BadRequestException("invalid_period");
    const overlap = await this.db.settlement.findFirst({ where: { ownerType: "MERCHANT", ownerId: p.merchantId, currency: p.currency, status: { not: "REJECTED" }, periodStart: { lt: p.periodEnd }, periodEnd: { gt: p.periodStart } } });
    if (overlap) throw new BadRequestException("overlapping_settlement");
    const [r] = await this.db.$queryRaw<any[]>`
      SELECT COALESCE(SUM(amount) FILTER (WHERE type='DEPOSIT'),0)::text AS deposits,
             COALESCE(SUM(amount) FILTER (WHERE type='WITHDRAWAL'),0)::text AS withdrawals,
             COALESCE(SUM("feeAmount"),0)::text AS fees, COUNT(*)::int AS count
      FROM "Transaction" WHERE "merchantId" = ${p.merchantId} AND currency = ${p.currency} AND status = 'SUCCEEDED'
        AND "completedAt" >= ${p.periodStart} AND "completedAt" < ${p.periodEnd}`;
    const gross = new Prisma.Decimal(r.deposits).sub(r.withdrawals);
    const fees = new Prisma.Decimal(r.fees);
    const s = await this.db.settlement.create({ data: { ownerType: "MERCHANT", ownerId: p.merchantId, currency: p.currency, periodStart: p.periodStart, periodEnd: p.periodEnd, gross, fees, net: gross.sub(fees) } });
    await this.approval("finance.settlement", "Hesaplaşma onayı", "Settlement", s.id, { ...r, gross: gross.toFixed(2), net: gross.sub(fees).toFixed(2) }, user);
    await this.audit.log({ actorId: user.id, action: "finance.settlement.create", entityType: "Settlement", entityId: s.id, after: r });
    return s;
  }

  @Get("stuck-steps")
  @RequirePerms("finance.read")
  stuck() { return this.db.stuckLedgerStep.findMany({ where: { resolvedAt: null }, orderBy: { createdAt: "desc" } }); }
}
