import { Controller, Get, Query } from "@nestjs/common";
import { Prisma } from "@gp/db";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { RequirePerms } from "../../common/auth";
import { parse } from "../../common/pagination";

const q = z.object({
  period: z.enum(["24h", "7d", "30d", "custom"]).default("7d"),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  granularity: z.enum(["hour", "day"]).default("day"),
  merchantId: z.string().optional(),
  providerId: z.string().optional(),
  merchantGroupId: z.string().optional(),
  providerGroupId: z.string().optional(),
});

function range(p: z.infer<typeof q>) {
  const to = p.period === "custom" && p.to ? p.to : new Date();
  const hours = { "24h": 24, "7d": 168, "30d": 720, custom: 0 }[p.period];
  const from = p.period === "custom" && p.from ? p.from : new Date(to.getTime() - hours * 3600_000);
  const span = to.getTime() - from.getTime();
  return { from, to, prevFrom: new Date(from.getTime() - span), prevTo: from };
}

@Controller("dashboard")
export class DashboardController {
  constructor(private readonly db: PrismaService) {}

  private filterSql(p: z.infer<typeof q>) {
    const parts: Prisma.Sql[] = [];
    if (p.merchantId) parts.push(Prisma.sql`t."merchantId" = ${p.merchantId}`);
    if (p.providerId) parts.push(Prisma.sql`t."providerId" = ${p.providerId}`);
    if (p.merchantGroupId) parts.push(Prisma.sql`m."groupId" = ${p.merchantGroupId}`);
    if (p.providerGroupId) parts.push(Prisma.sql`t."providerId" IN (SELECT "providerId" FROM "ProviderGroupMember" WHERE "groupId" = ${p.providerGroupId})`);
    return parts.length ? Prisma.sql`AND ${Prisma.join(parts, " AND ")}` : Prisma.empty;
  }

  private async kpis(from: Date, to: Date, f: Prisma.Sql) {
    const [r] = await this.db.$queryRaw<any[]>`
      SELECT
        COUNT(*) FILTER (WHERE t.type='DEPOSIT')::int AS deposits,
        COUNT(*) FILTER (WHERE t.type='DEPOSIT' AND t.status='SUCCEEDED')::int AS deposits_ok,
        COUNT(*) FILTER (WHERE t.type='WITHDRAWAL')::int AS withdrawals,
        COUNT(*) FILTER (WHERE t.type='WITHDRAWAL' AND t.status='SUCCEEDED')::int AS withdrawals_ok,
        COUNT(*) FILTER (WHERE t.status IN ('SUCCEEDED','FAILED','EXPIRED','CANCELLED','REFUNDED','RETURNED'))::int AS concluded,
        COUNT(*) FILTER (WHERE t.status='SUCCEEDED')::int AS succeeded,
        COUNT(*) FILTER (WHERE t.status IN ('REFUNDED','RETURNED'))::int AS refunds,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (t."completedAt" - t."createdAt")))
          FILTER (WHERE t.type='DEPOSIT' AND t.status='SUCCEEDED') AS median_completion_s
      FROM "Transaction" t JOIN "Merchant" m ON m.id = t."merchantId"
      WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to} ${f}`;
    return { ...r, successRate: r.concluded ? (r.succeeded / r.concluded) * 100 : null };
  }

  @Get("summary")
  @RequirePerms("dashboard.read")
  async summary(@Query() query: unknown) {
    const p = parse(q, query);
    const { from, to, prevFrom, prevTo } = range(p);
    const f = this.filterSql(p);
    const [current, previous] = await Promise.all([this.kpis(from, to, f), this.kpis(prevFrom, prevTo, f)]);

    const amounts = await this.db.$queryRaw<any[]>`
      SELECT t.currency, t.type, SUM(t.amount)::text AS total
      FROM "Transaction" t JOIN "Merchant" m ON m.id = t."merchantId"
      WHERE t.status = 'SUCCEEDED' AND t."createdAt" >= ${from} AND t."createdAt" < ${to} ${f}
      GROUP BY 1, 2`;
    const prevAmounts = await this.db.$queryRaw<any[]>`
      SELECT t.currency, t.type, SUM(t.amount)::text AS total
      FROM "Transaction" t JOIN "Merchant" m ON m.id = t."merchantId"
      WHERE t.status = 'SUCCEEDED' AND t."createdAt" >= ${prevFrom} AND t."createdAt" < ${prevTo} ${f}
      GROUP BY 1, 2`;

    const bucket = p.granularity === "hour" && to.getTime() - from.getTime() <= 3 * 86400_000 ? "hour" : "day";
    const series = await this.db.$queryRaw<any[]>`
      SELECT date_trunc(${bucket}, t."createdAt" AT TIME ZONE 'Europe/Istanbul') AS bucket,
        COUNT(*) FILTER (WHERE t.type='DEPOSIT')::int AS deposits,
        COUNT(*) FILTER (WHERE t.type='WITHDRAWAL')::int AS withdrawals,
        COUNT(*) FILTER (WHERE t.status='SUCCEEDED')::int AS succeeded,
        COUNT(*) FILTER (WHERE t.status IN ('SUCCEEDED','FAILED','EXPIRED','CANCELLED','REFUNDED','RETURNED'))::int AS concluded,
        COALESCE(SUM(t.amount) FILTER (WHERE t.status='SUCCEEDED' AND type='DEPOSIT'),0)::float AS deposit_amount,
        COALESCE(SUM(t.amount) FILTER (WHERE t.status='SUCCEEDED' AND type='WITHDRAWAL'),0)::float AS withdrawal_amount
      FROM "Transaction" t JOIN "Merchant" m ON m.id = t."merchantId"
      WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to} ${f}
      GROUP BY 1 ORDER BY 1`;

    const methods = await this.db.$queryRaw<any[]>`
      SELECT t."paymentMethod" AS method, COUNT(*)::int AS count
      FROM "Transaction" t JOIN "Merchant" m ON m.id = t."merchantId"
      WHERE t.type='DEPOSIT' AND t."createdAt" >= ${from} AND t."createdAt" < ${to} ${f}
      GROUP BY 1 ORDER BY 2 DESC`;

    const pendingApprovals = await this.db.approvalRequest.count({ where: { status: "PENDING" } });

    return { range: { from, to, bucket }, current, previous, amounts, prevAmounts, series, methods, pendingApprovals };
  }
}
