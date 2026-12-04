import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Query } from "@nestjs/common";
import { Prisma, postJournal, transactionPostings } from "@gp/db";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";
import { pageSchema, paged, parse } from "../../common/pagination";
import { OPEN_STATUSES, canTransition } from "./state-machine";
import { WebhookService } from "../../services/webhook.service";

const MAX_DAYS = 92;
const STATUSES = ["CREATED", "PENDING", "PROCESSING", "AWAITING_PROOF", "SUCCEEDED", "FAILED", "EXPIRED", "CANCELLED", "REFUNDED", "RETURNED", "UNKNOWN"] as const;

const listSchema = pageSchema.extend({
  tab: z.enum(["all", "open", "mine", "refunded", "returned", "expired", "unknown", "awaiting_proof", "risk_review"]).default("all"),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  q: z.string().min(3).optional(),
  type: z.enum(["DEPOSIT", "WITHDRAWAL"]).optional(),
  status: z.enum(STATUSES).optional(),
  riskStatus: z.enum(["NOT_CHECKED", "ALLOWED", "REVIEW", "BLOCKED"]).optional(),
  name: z.string().optional(),
  iban: z.string().optional(),
  amountMin: z.coerce.number().optional(),
  amountMax: z.coerce.number().optional(),
  merchantId: z.string().optional(),
  providerId: z.string().optional(),
  accountId: z.string().optional(),
  sort: z.enum(["createdAt", "amount"]).default("createdAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
});

const statusSchema = z.object({ status: z.enum(STATUSES), note: z.string().max(500).optional() });
const refundSchema = z.object({ amount: z.coerce.number().positive(), reason: z.string().min(3) });

@Controller("transactions")
export class TransactionsController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService, private readonly webhooks: WebhookService) {}

  @Get()
  @RequirePerms("transactions.read")
  async list(@Query() query: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(listSchema, query);
    const to = p.to ?? new Date();
    const from = p.from ?? new Date(to.getTime() - 86400_000);
    if (to.getTime() - from.getTime() > MAX_DAYS * 86400_000) throw new BadRequestException(`range_exceeds_${MAX_DAYS}_days`);

    const where: Prisma.TransactionWhereInput = { createdAt: { gte: from, lt: to } };
    if (user.merchantId) where.merchantId = user.merchantId; // üye işyeri kullanıcıları yalnızca kendi verisini görür
    const tabs: Record<string, Prisma.TransactionWhereInput> = {
      all: {}, open: { status: { in: OPEN_STATUSES } }, mine: { assigneeId: user.id },
      refunded: { status: "REFUNDED" }, returned: { status: "RETURNED", type: "WITHDRAWAL" },
      expired: { status: "EXPIRED", type: "DEPOSIT" }, unknown: { status: "UNKNOWN", type: "WITHDRAWAL" },
      awaiting_proof: { status: "AWAITING_PROOF" }, risk_review: { riskStatus: "REVIEW" },
    };
    Object.assign(where, tabs[p.tab]);
    if (p.type) where.type = p.type;
    if (p.status) where.status = p.status;
    if (p.riskStatus) where.riskStatus = p.riskStatus;
    if (p.merchantId && !user.merchantId) where.merchantId = p.merchantId;
    if (p.providerId) where.providerId = p.providerId;
    if (p.accountId) where.accountId = p.accountId;
    if (p.name) where.customerName = { contains: p.name, mode: "insensitive" };
    if (p.iban) where.customerIban = p.iban.replace(/\s/g, "").toUpperCase();
    if (p.amountMin != null || p.amountMax != null) where.amount = { gte: p.amountMin, lte: p.amountMax };
    if (p.q) {
      const q = p.q.trim();
      const num = /^\d+$/.test(q) ? BigInt(q) : undefined;
      where.OR = [
        ...(num ? [{ number: num }] : []),
        { merchantRef: { contains: q, mode: "insensitive" } }, { providerRef: { contains: q, mode: "insensitive" } },
        { customerName: { contains: q, mode: "insensitive" } }, { customerIban: { contains: q.replace(/\s/g, "").toUpperCase() } },
        { merchant: { name: { contains: q, mode: "insensitive" } } }, { provider: { name: { contains: q, mode: "insensitive" } } },
      ];
    }
    const [items, total] = await Promise.all([
      this.db.transaction.findMany({
        where, orderBy: { [p.sort]: p.dir }, skip: (p.page - 1) * p.pageSize, take: p.pageSize,
        include: { merchant: { select: { id: true, code: true, name: true } }, provider: { select: { id: true, code: true, name: true } }, account: { select: { id: true, iban: true, holderName: true, bank: { select: { name: true } } } } },
      }),
      this.db.transaction.count({ where }),
    ]);
    return paged(items, total, p.page, p.pageSize);
  }

  @Get(":id")
  @RequirePerms("transactions.read")
  async get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    const t = await this.db.transaction.findUnique({
      where: { id },
      include: {
        merchant: true, provider: true, account: { include: { bank: true } },
        events: { orderBy: { createdAt: "asc" } }, refunds: true, riskAssessments: true, screenings: true,
        journalEntries: { include: { postings: { include: { account: { select: { code: true, name: true } } } } } },
      },
    });
    if (!t || (user.merchantId && t.merchantId !== user.merchantId)) throw new NotFoundException();
    return t;
  }

  /** Operatör durum değişikliği: durum makinesi + defter kaydı + denetim tek veritabanı işleminde */
  @Patch(":id/status")
  @RequirePerms("transactions.update")
  async setStatus(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { status, note } = parse(statusSchema, body);
    const updated = await this.db.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<any[]>`SELECT id FROM "Transaction" WHERE id = ${id} FOR UPDATE`;
      if (!locked) throw new NotFoundException();
      const t = await tx.transaction.findUniqueOrThrow({ where: { id }, include: { merchant: true, provider: true } });
      if (!canTransition(t.status, status)) throw new BadRequestException(`invalid_transition_${t.status}_to_${status}`);
      if (status === "SUCCEEDED" && t.riskStatus === "BLOCKED") throw new BadRequestException("risk_blocked");
      if (status === "SUCCEEDED") {
        if (!t.provider) throw new BadRequestException("no_provider");
        const fee = await this.computeFee(tx, t.merchantId, t.type, t.amount);
        await postJournal(tx, { kind: t.type, currency: t.currency, transactionId: t.id, postedById: user.id,
          postings: transactionPostings({ type: t.type, amount: t.amount, fee, currency: t.currency, merchantCode: t.merchant.code, providerCode: t.provider.code }) });
        await tx.transaction.update({ where: { id }, data: { feeAmount: fee, completedAt: new Date() } });
      }
      if (status === "RETURNED" && t.provider) {
        // Geri dönen çekim: orijinal kaydı ters çevir
        const original = await tx.journalEntry.findFirst({ where: { transactionId: t.id, reversalOfId: null, kind: t.type }, include: { postings: { include: { account: true } } } });
        if (original) await postJournal(tx, { kind: "REVERSAL", currency: t.currency, transactionId: t.id, postedById: user.id, description: `Reversal of ${original.id}`,
          postings: original.postings.map((p) => ({ accountCode: p.account.code, amount: p.amount.neg() })) }).then((e) => tx.journalEntry.update({ where: { id: e.id }, data: { reversalOfId: original.id } }));
      }
      await tx.transactionEvent.create({ data: { transactionId: id, fromStatus: t.status, toStatus: status, actorId: user.id, source: "operator", note } });
      return tx.transaction.update({ where: { id }, data: { status } });
    });
    await this.audit.log({ actorId: user.id, action: "transaction.status", entityType: "Transaction", entityId: id, after: { status, note } });
    await this.webhooks.enqueueTransaction(id);
    return updated;
  }

  @Post(":id/assign")
  @RequirePerms("transactions.update")
  async assign(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    const t = await this.db.transaction.update({ where: { id }, data: { assigneeId: user.id } });
    await this.audit.log({ actorId: user.id, action: "transaction.assign", entityType: "Transaction", entityId: id });
    return t;
  }

  /** İade talebi: onay şemasına bağlı olarak onay bekler */
  @Post(":id/refunds")
  @RequirePerms("transactions.refund")
  async refund(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { amount, reason } = parse(refundSchema, body);
    const t = await this.db.transaction.findUniqueOrThrow({ where: { id }, include: { refunds: true } });
    if (t.status !== "SUCCEEDED" || t.type !== "DEPOSIT") throw new BadRequestException("not_refundable");
    const already = t.refunds.filter((r) => r.status !== "REJECTED").reduce((s, r) => s.add(r.amount), new Prisma.Decimal(0));
    if (already.add(amount).gt(t.amount)) throw new BadRequestException("refund_exceeds_amount");
    const refund = await this.db.refund.create({ data: { transactionId: id, amount: new Prisma.Decimal(amount), reason, initiatedBy: "merchant" } });
    const scheme = await this.db.approvalScheme.findUnique({ where: { key: "finance.adjustment" } });
    if (scheme) await this.db.approvalRequest.create({ data: { schemeId: scheme.id, entityType: "Refund", entityId: refund.id, payload: { amount, reason, transactionId: id }, requestedById: user.id } });
    await this.audit.log({ actorId: user.id, action: "refund.request", entityType: "Refund", entityId: refund.id, after: { amount, reason } });
    return refund;
  }

  private async computeFee(tx: Prisma.TransactionClient, merchantId: string, type: "DEPOSIT" | "WITHDRAWAL", amount: Prisma.Decimal) {
    const now = new Date();
    const fee = await tx.merchantFee.findFirst({ where: { merchantId, txType: type, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gt: now } }] }, orderBy: { validFrom: "desc" } });
    if (!fee) return new Prisma.Decimal(0);
    let v = amount.mul(fee.percent).div(100).add(fee.fixed);
    if (fee.minFee && v.lt(fee.minFee)) v = fee.minFee;
    return v.toDecimalPlaces(2);
  }
}

