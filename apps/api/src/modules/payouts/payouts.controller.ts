import { Controller, Get, Query } from "@nestjs/common";
import { Prisma } from "@gp/db";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { RequirePerms } from "../../common/auth";
import { pageSchema, paged, parse } from "../../common/pagination";

@Controller()
export class PayoutsController {
  constructor(private readonly db: PrismaService) {}

  /** Çekim takibi: her çekimin son denemesi, deneme sayısı ve son neden (son 90 gün) */
  @Get("payouts")
  @RequirePerms("transactions.read")
  async payouts(@Query() query: unknown) {
    const p = parse(pageSchema.extend({ q: z.string().optional(), status: z.string().optional() }), query);
    const since = new Date(Date.now() - 90 * 86400_000);
    const q = p.q?.trim();
    const search = q
      ? /^\d+$/.test(q) ? Prisma.sql`AND (t.number = ${BigInt(q)} OR t."merchantRef" ILIKE ${"%" + q + "%"})` : Prisma.sql`AND t."merchantRef" ILIKE ${"%" + q + "%"}`
      : Prisma.empty;
    const st = p.status ? Prisma.sql`AND t.status = ${p.status}::"TransactionStatus"` : Prisma.empty;
    const rows = await this.db.$queryRaw<any[]>`
      SELECT t.id, t.number, t."createdAt", t.amount::text, t.currency, t.status, t."paymentMethod", t."merchantRef",
             m.name AS merchant, m.code AS "merchantCode", pr.name AS provider, pr.code AS "providerCode",
             a.cnt::int AS attempts, a.last_status AS "lastAttemptStatus", a.last_reason AS reason, COUNT(*) OVER()::int AS total
      FROM "Transaction" t
      JOIN "Merchant" m ON m.id = t."merchantId"
      LEFT JOIN "Provider" pr ON pr.id = t."providerId"
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS cnt, (array_agg(status ORDER BY attempt DESC))[1] AS last_status, (array_agg(reason ORDER BY attempt DESC))[1] AS last_reason
        FROM "PayoutAttempt" pa WHERE pa."transactionId" = t.id
      ) a ON true
      WHERE t.type = 'WITHDRAWAL' AND t."createdAt" >= ${since} ${search} ${st}
      ORDER BY t."createdAt" DESC LIMIT ${p.pageSize} OFFSET ${(p.page - 1) * p.pageSize}`;
    return paged(rows, rows[0]?.total ?? 0, p.page, p.pageSize);
  }

  @Get("payouts/attempts")
  @RequirePerms("transactions.read")
  attempts(@Query("transactionId") transactionId: string) {
    return this.db.payoutAttempt.findMany({ where: { transactionId }, orderBy: { attempt: "asc" } });
  }

  /** Çekim iadeleri: beklenen / eşleşen / kalan tutar */
  @Get("payout-refunds")
  @RequirePerms("transactions.read")
  async refunds(@Query("status") status?: string) {
    const rows = await this.db.payoutRefund.findMany({ where: { status: status || undefined }, orderBy: { createdAt: "desc" } });
    const txs = await this.db.transaction.findMany({ where: { id: { in: rows.map((r) => r.transactionId) } }, select: { id: true, number: true, currency: true, merchant: { select: { name: true } } } });
    const byId = new Map(txs.map((t) => [t.id, t]));
    return rows.map((r) => ({ ...r, remaining: r.amount.sub(r.matched).toFixed(2), transaction: byId.get(r.transactionId) }));
  }
}
