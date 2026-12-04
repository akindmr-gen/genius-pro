import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";
import { parse } from "../../common/pagination";

const DIRECTIONS = ["DEPOSIT", "WITHDRAWAL"] as const;

@Controller("ops")
export class OpsController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  /** Yön başına son olay STOP ise kabul kapalıdır */
  async intakeState() {
    const out: Record<string, { open: boolean; since?: Date; reason?: string }> = {};
    for (const d of DIRECTIONS) {
      const last = await this.db.intakeEvent.findFirst({ where: { direction: { in: [d, "ALL"] } }, orderBy: { createdAt: "desc" } });
      out[d] = last?.action === "STOP" ? { open: false, since: last.createdAt, reason: last.reason } : { open: true, since: last?.createdAt };
    }
    return out;
  }

  @Get("monitoring")
  @RequirePerms("operations.read")
  async monitoring() {
    const expiryMin = Number((await this.db.setting.findUnique({ where: { key: "payment.deposit.expiryMinutes" } }))?.value ?? 30);
    const now = new Date();
    const nearExpiry = await this.db.transaction.count({ where: { type: "DEPOSIT", status: { in: ["CREATED", "PENDING"] }, createdAt: { lte: new Date(now.getTime() - expiryMin * 0.75 * 60000) }, expiresAt: { gt: now } } });
    const [unknownWd, riskDep, riskWd, unscreened, emptyLists, pendingApprovals, openExceptions, unmatchedLines] = await Promise.all([
      this.db.transaction.count({ where: { type: "WITHDRAWAL", status: "UNKNOWN" } }),
      this.db.transaction.count({ where: { type: "DEPOSIT", riskStatus: "REVIEW" } }),
      this.db.transaction.count({ where: { type: "WITHDRAWAL", riskStatus: "REVIEW" } }),
      this.db.transaction.count({ where: { riskStatus: "NOT_CHECKED", status: { in: ["CREATED", "PENDING", "PROCESSING"] } } }),
      this.db.sanctionsList.count({ where: { entries: { none: {} } } }),
      this.db.approvalRequest.count({ where: { status: "PENDING" } }),
      this.db.reconException.count({ where: { resolvedAt: null } }),
      this.db.bankStatementLine.count({ where: { status: "UNMATCHED" } }),
    ]);
    const intake = await this.intakeState();
    const stopped = Object.values(intake).filter((x) => !x.open).length;
    const signals = [
      { key: "deposits_near_expiry", value: nearExpiry, level: nearExpiry > 20 ? "critical" : nearExpiry > 5 ? "warning" : "ok" },
      { key: "unknown_withdrawals", value: unknownWd, level: unknownWd > 0 ? "warning" : "ok" },
      { key: "risk_review_deposits", value: riskDep, level: riskDep > 10 ? "warning" : "ok" },
      { key: "risk_review_withdrawals", value: riskWd, level: riskWd > 5 ? "warning" : "ok" },
      { key: "unscreened_open", value: unscreened, level: unscreened > 0 ? "critical" : "ok" },
      { key: "sanctions_lists_empty", value: emptyLists, level: emptyLists > 0 ? "critical" : "ok" },
      { key: "intake_stopped", value: stopped, level: stopped ? "warning" : "ok" },
      { key: "open_tasks", value: pendingApprovals + openExceptions, level: "ok" },
      { key: "unmatched_bank_lines", value: unmatchedLines, level: unmatchedLines > 0 ? "warning" : "ok" },
    ];
    const load = signals.some((s) => s.level === "critical") ? "critical" : signals.some((s) => s.level === "warning") ? "elevated" : "normal";
    const webhooks = await this.db.$queryRaw<any[]>`
      SELECT date_trunc('hour', "createdAt" AT TIME ZONE 'Europe/Istanbul') AS hour,
        COUNT(*) FILTER (WHERE "deliveredAt" IS NOT NULL)::int AS delivered,
        COUNT(*) FILTER (WHERE "deliveredAt" IS NULL AND attempts < 8)::int AS pending,
        COUNT(*) FILTER (WHERE "deliveredAt" IS NULL AND attempts >= 8)::int AS failed
      FROM "WebhookDelivery" WHERE "createdAt" >= now() - interval '24 hours' GROUP BY 1 ORDER BY 1`;
    return { load, signals, intake, webhooks, at: now };
  }

  @Get("intake")
  @RequirePerms("operations.read")
  async intake() {
    const [state, history, pending] = await Promise.all([
      this.intakeState(),
      this.db.intakeEvent.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
      this.db.approvalRequest.findMany({ where: { entityType: "Intake", status: "PENDING" }, include: { requestedBy: { select: { name: true } } } }),
    ]);
    return { state, history, pending };
  }

  /** Acil durdurma: anında etkili */
  @Post("intake/stop")
  @RequirePerms("operations.suspense")
  async stop(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { direction, reason } = parse(z.object({ direction: z.enum(["DEPOSIT", "WITHDRAWAL", "ALL"]), reason: z.string().min(5) }), body);
    const ev = await this.db.intakeEvent.create({ data: { direction, action: "STOP", reason, actorId: user.id } });
    await this.audit.log({ actorId: user.id, action: "intake.stop", entityType: "Intake", entityId: direction, after: { reason } });
    return ev;
  }

  /** Yeniden açma: ikinci bir kişinin onayını bekler */
  @Post("intake/reopen")
  @RequirePerms("operations.suspense")
  async reopen(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { direction, reason } = parse(z.object({ direction: z.enum(["DEPOSIT", "WITHDRAWAL", "ALL"]), reason: z.string().min(5) }), body);
    const state = await this.intakeState();
    if (direction !== "ALL" && state[direction].open) throw new BadRequestException("already_open");
    const scheme = await this.db.approvalScheme.upsert({ where: { key: "intake.reopen" }, update: {}, create: { key: "intake.reopen", name: "İşlem kabulünü yeniden aç", requiredCount: 1, roleKeys: ["super_admin", "operator"] } });
    const req = await this.db.approvalRequest.create({ data: { schemeId: scheme.id, entityType: "Intake", entityId: direction, payload: { action: "reopen", direction, reason }, requestedById: user.id } });
    await this.audit.log({ actorId: user.id, action: "intake.reopen.request", entityType: "Intake", entityId: direction, after: { reason } });
    return { pendingApproval: req.id };
  }

  // ── Hareket eşleştirme önerileri
  @Get("match-suggestions")
  @RequirePerms("operations.read")
  async suggestions() {
    const [suggested, unmatched] = await Promise.all([
      this.db.bankStatementLine.findMany({ where: { status: "SUGGESTED" }, orderBy: { bookedAt: "desc" }, include: { account: { select: { iban: true, provider: { select: { code: true, name: true } } } }, matches: { where: { confirmed: false }, include: { transaction: { select: { id: true, number: true, amount: true, customerName: true, merchantRef: true, status: true } } } } } }),
      this.db.bankStatementLine.findMany({ where: { status: "UNMATCHED" }, orderBy: { bookedAt: "desc" }, include: { account: { select: { iban: true, provider: { select: { code: true, name: true } } } } } }),
    ]);
    return { suggested, unmatched };
  }

  @Post("match-suggestions/:matchId/decide")
  @RequirePerms("operations.match")
  async decideMatch(@Param("matchId") matchId: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { accept } = parse(z.object({ accept: z.boolean() }), body);
    const m = await this.db.statementMatch.findUnique({ where: { id: matchId }, include: { line: true } });
    if (!m) throw new NotFoundException();
    if (m.line.status !== "SUGGESTED") throw new BadRequestException("not_suggested");
    await this.db.$transaction([
      this.db.statementMatch.update({ where: { id: matchId }, data: accept ? { confirmed: true, confirmedById: user.id } : { score: 0 } }),
      this.db.bankStatementLine.update({ where: { id: m.lineId }, data: { status: accept ? "MATCHED" : "UNMATCHED" } }),
    ]);
    await this.audit.log({ actorId: user.id, action: accept ? "match.accept" : "match.reject", entityType: "BankStatementLine", entityId: m.lineId, after: { transactionId: m.transactionId, score: m.score } });
    return { ok: true };
  }

  // ── İstisnalar
  @Get("exceptions")
  @RequirePerms("operations.read")
  exceptions() {
    return this.db.reconException.findMany({ orderBy: [{ resolvedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }] });
  }

  /** Çözüm: CLOSE doğrudan kapatır; defteri etkileyen çözümler dört göz onayına düşen düzeltme talebi açar */
  @Post("exceptions/:id/resolve")
  @RequirePerms("operations.suspense")
  async resolve(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ action: z.enum(["CLOSE", "PROVIDER_RECEIVABLE", "MERCHANT_DEBIT"]), reason: z.string().min(5), accountCode: z.string().optional() }), body);
    const ex = await this.db.reconException.findUnique({ where: { id } });
    if (!ex) throw new NotFoundException();
    if (ex.resolvedAt) throw new BadRequestException("already_resolved");
    let approvalId: string | undefined;
    if (p.action !== "CLOSE") {
      const detail = (ex.detail ?? {}) as any;
      const amount = detail.actual && detail.expected ? Number(detail.actual) - Number(detail.expected) : Number(detail.amount ?? 0);
      if (!p.accountCode) throw new BadRequestException("account_code_required");
      const scheme = await this.db.approvalScheme.findUniqueOrThrow({ where: { key: "finance.adjustment" } });
      const req = await this.db.approvalRequest.create({ data: { schemeId: scheme.id, entityType: "Adjustment", entityId: ex.id, requestedById: user.id,
        payload: { accountCode: p.accountCode, counterCode: `PLATFORM:SUSPENSE:${detail.currency ?? "TRY"}`, amount, currency: detail.currency ?? "TRY", reason: `${p.action}: ${p.reason}` } } });
      approvalId = req.id;
    }
    await this.db.reconException.update({ where: { id }, data: { resolvedAt: new Date(), detail: { ...(ex.detail as object), resolution: p.action, reason: p.reason, by: user.id, approvalId } } });
    await this.audit.log({ actorId: user.id, action: "exception.resolve", entityType: "ReconException", entityId: id, after: p });
    return { ok: true, approvalId };
  }

  // ── Askıdaki paralar
  @Get("suspense")
  @RequirePerms("operations.read")
  suspense() {
    return this.db.bankStatementLine.findMany({ where: { status: { in: ["SUSPENSE", "REFUND_REQUESTED", "REFUNDED"] } }, orderBy: { bookedAt: "desc" }, include: { account: { select: { iban: true, provider: { select: { name: true } } } } } });
  }

  /** Askıdaki parayı gönderene iade: onaya düşer */
  @Post("suspense/:lineId/refund")
  @RequirePerms("operations.suspense")
  async suspenseRefund(@Param("lineId") lineId: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { reason } = parse(z.object({ reason: z.string().min(5) }), body);
    const line = await this.db.bankStatementLine.findUnique({ where: { id: lineId } });
    if (!line || line.status !== "SUSPENSE") throw new BadRequestException("not_in_suspense");
    if (!line.counterIban) throw new BadRequestException("no_counter_iban");
    const scheme = await this.db.approvalScheme.upsert({ where: { key: "suspense.refund" }, update: {}, create: { key: "suspense.refund", name: "Askı iadesi", requiredCount: 1, roleKeys: ["finance", "super_admin"] } });
    const req = await this.db.approvalRequest.create({ data: { schemeId: scheme.id, entityType: "SuspenseRefund", entityId: lineId, requestedById: user.id, payload: { amount: line.amount.toString(), currency: line.currency, toIban: line.counterIban, reason } } });
    await this.db.bankStatementLine.update({ where: { id: lineId }, data: { status: "REFUND_REQUESTED" } });
    await this.audit.log({ actorId: user.id, action: "suspense.refund.request", entityType: "BankStatementLine", entityId: lineId, after: { reason } });
    return { pendingApproval: req.id };
  }
}
