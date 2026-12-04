import { BadRequestException, Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Req, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import { Prisma, accountCodes } from "@gp/db";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { Public } from "../../common/auth";
import { parse } from "../../common/pagination";
import { ApiKeyGuard } from "./api-key.guard";
import { RiskService } from "../../services/risk.service";
import { RoutingService, validIban } from "../../services/routing.service";
import { WebhookService } from "../../services/webhook.service";

const base = z.object({
  merchantRef: z.string().min(3).max(64),
  amount: z.coerce.number().positive().max(10_000_000),
  currency: z.string().length(3).default("TRY"),
  customerName: z.string().min(3).max(120),
  customerRef: z.string().max(64).optional(),
  paymentMethod: z.enum(["BANK_TRANSFER", "FAST", "CARD", "WALLET"]).default("BANK_TRANSFER"),
});
const depositSchema = base.extend({ customerIban: z.string().optional() });
const withdrawalSchema = base.extend({ customerIban: z.string() });

const view = (t: any) => ({
  id: t.id, number: t.number.toString(), merchantRef: t.merchantRef, type: t.type, status: t.status, riskStatus: t.riskStatus,
  amount: t.amount.toString(), currency: t.currency, expiresAt: t.expiresAt, createdAt: t.createdAt,
  ...(t.type === "DEPOSIT" && t.account && t.status === "PENDING" ? { payTo: { iban: t.account.iban, holderName: t.account.holderName, reference: t.number.toString() } } : {}),
});

/** Üye işyerlerinin entegre olduğu dış API (v1). Panel oturumu değil, API anahtarı kullanır. */
@Public()
@UseGuards(ApiKeyGuard)
@Controller("v1")
export class V1Controller {
  constructor(private readonly db: PrismaService, private readonly risk: RiskService, private readonly routing: RoutingService, private readonly webhooks: WebhookService) {}

  private async intakeOpen(direction: "DEPOSIT" | "WITHDRAWAL") {
    const last = await this.db.intakeEvent.findFirst({ where: { direction: { in: [direction, "ALL"] } }, orderBy: { createdAt: "desc" } });
    return last?.action !== "STOP";
  }

  private async existing(merchantId: string, merchantRef: string) {
    return this.db.transaction.findUnique({ where: { merchantId_merchantRef: { merchantId, merchantRef } }, include: { account: true } });
  }

  private async create(app: any, type: "DEPOSIT" | "WITHDRAWAL", p: z.infer<typeof base> & { customerIban?: string }) {
    const merchant = app.merchant;
    // Idempotency: aynı merchantRef tekrar gelirse mevcut işlem döner
    const prev = await this.existing(merchant.id, p.merchantRef);
    if (prev) return view(prev);
    if (merchant.kycStatus !== "VERIFIED") throw new BadRequestException("merchant_kyc_not_verified");
    if (!(await this.intakeOpen(type))) throw new ServiceUnavailableException("intake_stopped");
    if (p.customerIban) {
      const iban = p.customerIban.replace(/\s/g, "").toUpperCase();
      const rule = await this.db.ibanRule.findUnique({ where: { countryCode: iban.slice(0, 2) } });
      if (!validIban(iban, rule)) throw new BadRequestException("invalid_iban");
      p.customerIban = iban;
    }
    const amount = new Prisma.Decimal(p.amount);
    if (type === "WITHDRAWAL") {
      // Kullanılabilir bakiye = defter bakiyesi − bloke − bekleyen çekimler
      const [b] = await this.db.$queryRaw<any[]>`SELECT (-balance - held)::text AS available FROM "LedgerBalance" WHERE code = ${accountCodes.merchant(merchant.code, p.currency)}`;
      const pending = await this.db.transaction.aggregate({ where: { merchantId: merchant.id, type: "WITHDRAWAL", currency: p.currency, status: { in: ["CREATED", "PENDING", "PROCESSING", "AWAITING_PROOF", "UNKNOWN"] } }, _sum: { amount: true } });
      const available = new Prisma.Decimal(b?.available ?? 0).sub(pending._sum.amount ?? 0);
      if (available.lt(amount)) throw new BadRequestException("insufficient_balance");
    }
    const route = await this.routing.route({ amount, method: p.paymentMethod, merchantGroupId: merchant.groupId, type });
    if (!route) throw new ServiceUnavailableException("no_route_available");
    const expiryMin = Number((await this.db.setting.findUnique({ where: { key: "payment.deposit.expiryMinutes" } }))?.value ?? 30);
    const risk = await this.risk.assess({ type, amount, customerName: p.customerName, customerRef: p.customerRef, customerIban: p.customerIban, merchantId: merchant.id });
    const status = risk.decision === "BLOCKED" ? "FAILED" : "PENDING";
    const t = await this.db.transaction.create({
      data: {
        type, status, riskStatus: risk.decision, riskScore: risk.score, amount, currency: p.currency, paymentMethod: p.paymentMethod,
        merchantId: merchant.id, providerId: route.providerId, accountId: route.account.id, merchantRef: p.merchantRef,
        customerName: p.customerName, customerRef: p.customerRef, customerIban: p.customerIban,
        expiresAt: type === "DEPOSIT" ? new Date(Date.now() + expiryMin * 60000) : null,
        events: { create: [{ toStatus: "CREATED", source: "merchant" }, { fromStatus: "CREATED", toStatus: status, source: "system", note: risk.decision === "BLOCKED" ? "risk_blocked" : undefined, data: { risk: risk.hits } as any }] },
      },
      include: { account: true },
    });
    await this.db.riskAssessment.create({ data: { transactionId: t.id, score: risk.score, decision: risk.decision, hits: risk.hits as any } });
    await this.db.screeningResult.create({ data: { transactionId: t.id, subjectName: p.customerName, matchedEntryId: risk.screening.entryId, score: risk.screening.score, decision: risk.screening.score >= 85 ? "POTENTIAL" : "CLEAR" } });
    // Yüksek tutarlı çekim: onay şemasına düşer
    if (type === "WITHDRAWAL" && status === "PENDING") {
      const scheme = await this.db.approvalScheme.findUnique({ where: { key: "withdrawal.large" } });
      const admin = await this.db.user.findFirst({ where: { roles: { some: { role: { key: "super_admin" } } } } });
      if (scheme?.active && scheme.thresholdAmt && amount.gte(scheme.thresholdAmt) && admin)
        await this.db.approvalRequest.create({ data: { schemeId: scheme.id, entityType: "Transaction", entityId: t.id, payload: { merchantRef: p.merchantRef, amount: p.amount, source: "api" }, requestedById: admin.id } });
    }
    await this.webhooks.enqueueTransaction(t.id);
    return view(t);
  }

  @Post("deposits")
  @HttpCode(201)
  deposit(@Req() req: any, @Body() body: unknown) { return this.create(req.apiApp, "DEPOSIT", parse(depositSchema, body)); }

  @Post("withdrawals")
  @HttpCode(201)
  withdrawal(@Req() req: any, @Body() body: unknown) { return this.create(req.apiApp, "WITHDRAWAL", parse(withdrawalSchema, body)); }

  @Get("transactions/:merchantRef")
  async get(@Req() req: any, @Param("merchantRef") ref: string) {
    const t = await this.existing(req.apiApp.merchant.id, ref);
    if (!t) throw new NotFoundException();
    return view(t);
  }

  @Get("balance")
  async balance(@Req() req: any) {
    const rows = await this.db.$queryRaw<any[]>`SELECT currency, (-balance)::text AS balance, held::text AS held FROM "LedgerBalance" WHERE "ownerType"='MERCHANT' AND "ownerId" = ${req.apiApp.merchant.id}`;
    return rows;
  }
}
