import { BadRequestException, Body, Controller, Get, Param, Post, Query, Res } from "@nestjs/common";
import { Prisma } from "@gp/db";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";
import { parse } from "../../common/pagination";

const rangeSchema = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() });
const range = (q: unknown) => {
  const p = parse(rangeSchema, q);
  const to = p.to ?? new Date();
  return { from: p.from ?? new Date(to.getTime() - 30 * 86400_000), to };
};

@Controller()
export class ReportsController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  // ── İşlem analizi: üye işyeri / sağlayıcı / yöntem / saat kırılımları
  @Get("reports/analysis")
  @RequirePerms("transactions.read")
  async analysis(@Query() query: unknown) {
    const { from, to } = range(query);
    const breakdown = (dim: Prisma.Sql, join: Prisma.Sql = Prisma.empty) => this.db.$queryRaw<any[]>`
      SELECT ${dim} AS key, COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE t.status='SUCCEEDED')::int AS succeeded,
        COUNT(*) FILTER (WHERE t.status IN ('FAILED','EXPIRED','CANCELLED'))::int AS failed,
        COALESCE(SUM(t.amount) FILTER (WHERE t.status='SUCCEEDED'),0)::float AS volume,
        COALESCE(SUM(t."feeAmount"),0)::float AS fees,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (t."completedAt" - t."createdAt"))) FILTER (WHERE t.status='SUCCEEDED')::float AS median_s
      FROM "Transaction" t ${join}
      WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to}
      GROUP BY 1 ORDER BY total DESC`;
    const [byMerchant, byProvider, byMethod, byType, byHour] = await Promise.all([
      breakdown(Prisma.sql`m.name`, Prisma.sql`JOIN "Merchant" m ON m.id = t."merchantId"`),
      breakdown(Prisma.sql`p.name`, Prisma.sql`JOIN "Provider" p ON p.id = t."providerId"`),
      breakdown(Prisma.sql`t."paymentMethod"`),
      breakdown(Prisma.sql`t.type::text`),
      this.db.$queryRaw<any[]>`
        SELECT EXTRACT(HOUR FROM t."createdAt" AT TIME ZONE 'Europe/Istanbul')::int AS hour, COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE t.status='SUCCEEDED')::int AS succeeded
        FROM "Transaction" t WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to} GROUP BY 1 ORDER BY 1`,
    ]);
    return { from, to, byMerchant, byProvider, byMethod, byType, byHour };
  }

  // ── Sağlayıcı raporları
  @Get("reports/providers")
  @RequirePerms("recon.read")
  async providers(@Query() query: unknown) {
    const { from, to } = range(query);
    return this.db.$queryRaw<any[]>`
      SELECT p.id, p.code, p.name,
        COUNT(t.*) FILTER (WHERE t.type='DEPOSIT')::int AS deposits,
        COUNT(t.*) FILTER (WHERE t.type='WITHDRAWAL')::int AS withdrawals,
        COALESCE(SUM(t.amount) FILTER (WHERE t.status='SUCCEEDED' AND t.type='DEPOSIT'),0)::text AS deposit_volume,
        COALESCE(SUM(t.amount) FILTER (WHERE t.status='SUCCEEDED' AND t.type='WITHDRAWAL'),0)::text AS withdrawal_volume,
        COALESCE(SUM(t."feeAmount"),0)::text AS fees,
        ROUND(100.0 * COUNT(t.*) FILTER (WHERE t.status='SUCCEEDED') / NULLIF(COUNT(t.*) FILTER (WHERE t.status NOT IN ('CREATED','PENDING','PROCESSING')),0), 1)::float AS success_rate,
        (SELECT COUNT(*) FROM "BankStatementLine" l JOIN "ProviderAccount" a ON a.id = l."accountId" WHERE a."providerId" = p.id AND l.status IN ('UNMATCHED','SUGGESTED'))::int AS open_lines
      FROM "Provider" p LEFT JOIN "Transaction" t ON t."providerId" = p.id AND t."createdAt" >= ${from} AND t."createdAt" < ${to}
      GROUP BY p.id ORDER BY p.code`;
  }

  // ── Mutabakat dönemleri
  @Get("recon/periods")
  @RequirePerms("recon.read")
  periods() { return this.db.reconPeriod.findMany({ orderBy: { start: "desc" } }); }

  /** Dönemi çalıştırır: sistem işlemleri ile banka hareketlerini sağlayıcı bazında karşılaştırır */
  @Post("recon/periods")
  @RequirePerms("recon.run")
  async runPeriod(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ providerId: z.string().optional(), start: z.coerce.date(), end: z.coerce.date() }), body);
    if (p.end <= p.start) throw new BadRequestException("invalid_period");
    const prov = p.providerId ? Prisma.sql`AND a."providerId" = ${p.providerId}` : Prisma.empty;
    const provT = p.providerId ? Prisma.sql`AND t."providerId" = ${p.providerId}` : Prisma.empty;
    const [sys] = await this.db.$queryRaw<any[]>`
      SELECT COUNT(*)::int AS count, COALESCE(SUM(amount),0)::text AS amount FROM "Transaction" t
      WHERE t.type='DEPOSIT' AND t.status='SUCCEEDED' AND t."completedAt" >= ${p.start} AND t."completedAt" < ${p.end} ${provT}`;
    const bank = await this.db.$queryRaw<any[]>`
      SELECT l.status, COUNT(*)::int AS count, COALESCE(SUM(l.amount),0)::text AS amount FROM "BankStatementLine" l JOIN "ProviderAccount" a ON a.id = l."accountId"
      WHERE l."bookedAt" >= ${p.start} AND l."bookedAt" < ${p.end} ${prov} GROUP BY 1`;
    const matched = bank.find((b) => b.status === "MATCHED");
    const summary = { system: sys, bank, difference: new Prisma.Decimal(sys.amount).sub(matched?.amount ?? 0).toFixed(2) };
    const period = await this.db.reconPeriod.create({ data: { providerId: p.providerId, start: p.start, end: p.end, status: bank.some((b) => b.status !== "MATCHED") ? "MATCHING" : "CLOSED", summary } });
    await this.audit.log({ actorId: user.id, action: "recon.run", entityType: "ReconPeriod", entityId: period.id, after: summary });
    return period;
  }

  // ── Bütünlük kontrolleri
  @Get("recon/integrity")
  @RequirePerms("recon.read")
  integrity() { return this.db.integrityCheck.findMany({ orderBy: { runAt: "desc" }, take: 100 }); }

  @Post("recon/integrity/run")
  @RequirePerms("recon.run")
  async runIntegrity(@CurrentUser() user: AuthUser) {
    const q = (sql: Prisma.Sql) => this.db.$queryRaw<any[]>(sql).then((r) => r[0]);
    const checks: [string, Prisma.Sql, (r: any) => boolean][] = [
      ["ledger.total_zero", Prisma.sql`SELECT COALESCE(SUM(amount),0)::text AS v FROM "LedgerPosting"`, (r) => Number(r.v) === 0],
      ["ledger.entries_balanced", Prisma.sql`SELECT COUNT(*)::int AS v FROM (SELECT "entryId" FROM "LedgerPosting" GROUP BY 1 HAVING SUM(amount) <> 0) x`, (r) => r.v === 0],
      ["tx.succeeded_have_journal", Prisma.sql`SELECT COUNT(*)::int AS v FROM "Transaction" t WHERE t.status IN ('SUCCEEDED','RETURNED') AND NOT EXISTS (SELECT 1 FROM "JournalEntry" j WHERE j."transactionId" = t.id AND j.kind = t.type::text)`, (r) => r.v === 0],
      ["tx.unsucceeded_no_journal", Prisma.sql`SELECT COUNT(*)::int AS v FROM "Transaction" t WHERE t.status IN ('FAILED','EXPIRED','CANCELLED','PENDING','CREATED') AND EXISTS (SELECT 1 FROM "JournalEntry" j WHERE j."transactionId" = t.id)`, (r) => r.v === 0],
      ["audit.hash_chain", Prisma.sql`SELECT COUNT(*)::int AS v FROM (SELECT hash, "prevHash", LAG(hash) OVER (ORDER BY id) AS expected FROM "AuditLog") x WHERE x.expected IS NOT NULL AND x."prevHash" IS DISTINCT FROM x.expected`, (r) => r.v === 0],
      ["merchant.no_negative_available", Prisma.sql`SELECT COUNT(*)::int AS v FROM "LedgerBalance" WHERE "ownerType"='MERCHANT' AND -balance - held < 0`, (r) => r.v === 0],
    ];
    const results = [];
    for (const [key, sql, ok] of checks) {
      const r = await q(sql);
      results.push(await this.db.integrityCheck.create({ data: { key, ok: ok(r), detail: r } }));
    }
    await this.audit.log({ actorId: user.id, action: "integrity.run", entityType: "IntegrityCheck", after: results.map((r) => ({ key: r.key, ok: r.ok })) });
    return results;
  }

  // ── Dışa aktarımlar (CSV; büyük aralıklar ileride kuyruk işçisine taşınır)
  @Get("exports")
  @RequirePerms("recon.read")
  exports() { return this.db.exportJob.findMany({ orderBy: { createdAt: "desc" }, take: 100 }); }

  @Post("exports")
  @RequirePerms("reports.export")
  async createExport(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ kind: z.enum(["transactions", "journal"]), from: z.coerce.date(), to: z.coerce.date() }), body);
    if (p.to.getTime() - p.from.getTime() > 366 * 86400_000) throw new BadRequestException("range_too_large");
    const job = await this.db.exportJob.create({ data: { requestedBy: user.id, kind: p.kind, params: { from: p.from, to: p.to }, status: "DONE", finishedAt: new Date() } });
    await this.audit.log({ actorId: user.id, action: "export.create", entityType: "ExportJob", entityId: job.id, after: p });
    return job;
  }

  @Get("exports/:id/download")
  @RequirePerms("reports.export")
  async download(@Param("id") id: string, @Res() res: any, @CurrentUser() user: AuthUser) {
    const job = await this.db.exportJob.findUniqueOrThrow({ where: { id } });
    const { from, to } = job.params as any;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    let lines: string[];
    if (job.kind === "transactions") {
      const rows = await this.db.transaction.findMany({ where: { createdAt: { gte: new Date(from), lt: new Date(to) } }, include: { merchant: { select: { code: true } }, provider: { select: { code: true } } }, orderBy: { createdAt: "asc" } });
      lines = ["number;createdAt;type;status;amount;fee;currency;merchant;provider;merchantRef;providerRef", ...rows.map((t) => [t.number, t.createdAt.toISOString(), t.type, t.status, t.amount, t.feeAmount, t.currency, t.merchant.code, t.provider?.code, t.merchantRef, t.providerRef].map(esc).join(";"))];
    } else {
      const rows = await this.db.ledgerPosting.findMany({ where: { createdAt: { gte: new Date(from), lt: new Date(to) } }, include: { account: { select: { code: true } }, entry: { select: { kind: true } } }, orderBy: { id: "asc" } });
      lines = ["entryId;kind;account;amount;currency;createdAt", ...rows.map((r) => [r.entryId, r.entry.kind, r.account.code, r.amount, r.currency, r.createdAt.toISOString()].map(esc).join(";"))];
    }
    await this.audit.log({ actorId: user.id, action: "export.download", entityType: "ExportJob", entityId: id });
    res.setHeader("content-type", "text/csv; charset=utf-8");
    res.setHeader("content-disposition", `attachment; filename="${job.kind}-${id}.csv"`);
    res.send("﻿" + lines.join("\n"));
  }
}
