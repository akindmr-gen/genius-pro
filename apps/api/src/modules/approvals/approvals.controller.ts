import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, Post, Query } from "@nestjs/common";
import { Prisma, accountCodes, postJournal } from "@gp/db";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";
import { parse } from "../../common/pagination";

@Controller("approvals")
export class ApprovalsController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  @Get()
  @RequirePerms("approvals.decide")
  list(@Query("status") status: "PENDING" | "APPROVED" | "REJECTED" = "PENDING") {
    return this.db.approvalRequest.findMany({ where: { status }, include: { scheme: true, requestedBy: { select: { name: true } }, decisions: { include: { user: { select: { name: true } } } } }, orderBy: { createdAt: "desc" } });
  }

  @Get("count")
  count(@CurrentUser() user: AuthUser) {
    return this.db.approvalRequest.count({ where: { status: "PENDING", requestedById: { not: user.id }, decisions: { none: { userId: user.id } } } });
  }

  @Post(":id/decide")
  @RequirePerms("approvals.decide")
  async decide(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const { approve, note } = parse(z.object({ approve: z.boolean(), note: z.string().optional() }), body);
    const result = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ApprovalRequest" WHERE id = ${id} FOR UPDATE`;
      const req = await tx.approvalRequest.findUniqueOrThrow({ where: { id }, include: { scheme: true, decisions: true } });
      if (req.status !== "PENDING") throw new BadRequestException("already_resolved");
      if (req.requestedById === user.id) throw new ForbiddenException("four_eyes_self_approval");
      if (req.scheme.roleKeys.length) {
        const roles = await tx.userRole.findMany({ where: { userId: user.id }, include: { role: true } });
        if (!roles.some((r) => req.scheme.roleKeys.includes(r.role.key))) throw new ForbiddenException("role_not_allowed_for_scheme");
      }
      await tx.approvalDecision.create({ data: { requestId: id, userId: user.id, approve, note } });
      if (!approve) {
        const map: Record<string, () => Promise<unknown>> = {
          CollectionPayout: () => tx.collectionPayout.update({ where: { id: req.entityId }, data: { status: "REJECTED" } }),
          CommissionCollection: () => tx.commissionCollection.update({ where: { id: req.entityId }, data: { status: "REJECTED" } }),
          Settlement: () => tx.settlement.update({ where: { id: req.entityId }, data: { status: "REJECTED" } }),
          SuspenseRefund: () => tx.bankStatementLine.update({ where: { id: req.entityId }, data: { status: "SUSPENSE" } }),
          Refund: () => tx.refund.update({ where: { id: req.entityId }, data: { status: "REJECTED" } }),
        };
        await map[req.entityType]?.();
        return tx.approvalRequest.update({ where: { id }, data: { status: "REJECTED", resolvedAt: new Date() } });
      }
      if (req.decisions.filter((d) => d.approve).length + 1 < req.scheme.requiredCount) return req;
      await this.execute(tx, req, user);
      return tx.approvalRequest.update({ where: { id }, data: { status: "APPROVED", resolvedAt: new Date() } });
    });
    await this.audit.log({ actorId: user.id, action: approve ? "approval.approve" : "approval.reject", entityType: "ApprovalRequest", entityId: id, after: { note } });
    return result;
  }

  /** Onaylanan talebin etkisini uygular */
  private async execute(tx: Prisma.TransactionClient, req: { id: string; entityType: string; entityId: string; payload: any }, user: AuthUser) {
    const p = req.payload;
    if (req.entityType === "Adjustment") {
      const amt = new Prisma.Decimal(p.amount);
      await postJournal(tx, { kind: "ADJUSTMENT", currency: p.currency, description: p.reason, postedById: user.id,
        postings: [{ accountCode: p.accountCode, amount: amt }, { accountCode: p.counterCode, amount: amt.neg() }] });
    } else if ((req.entityType === "Merchant" || req.entityType === "Provider") && p.action === "close") {
      if (req.entityType === "Merchant") await tx.merchant.update({ where: { id: req.entityId }, data: { status: "CLOSED" } });
      else await tx.provider.update({ where: { id: req.entityId }, data: { status: "CLOSED" } });
    } else if (req.entityType === "Intake" && p.action === "reopen") {
      await tx.intakeEvent.create({ data: { direction: p.direction, action: "REOPEN", reason: p.reason, actorId: user.id, approvalId: req.id } });
    } else if (req.entityType === "Transfer") {
      // Kaynağın doğal bakiyesi azalır, hedefinki artar (sign: varlık +1, yükümlülük -1)
      const amt = new Prisma.Decimal(p.amount).mul(-(p.sign ?? -1));
      await postJournal(tx, { kind: "TRANSFER", currency: p.currency, description: p.description, postedById: user.id,
        postings: [{ accountCode: p.fromCode, amount: amt }, { accountCode: p.toCode, amount: amt.neg() }] });
    } else if (req.entityType === "CollectionPayout") {
      const row = await tx.collectionPayout.findUniqueOrThrow({ where: { id: req.entityId } });
      const [m, pr] = await Promise.all([tx.merchant.findUniqueOrThrow({ where: { id: row.merchantId } }), tx.provider.findUniqueOrThrow({ where: { id: row.providerId } })]);
      const e = await postJournal(tx, { kind: "COLLECTION_PAYOUT", currency: row.currency, description: `Payout to ${row.toIban}`, postedById: user.id,
        postings: [{ accountCode: accountCodes.merchant(m.code, row.currency), amount: row.amount }, { accountCode: accountCodes.provider(pr.code, row.currency), amount: row.amount.neg() }] });
      await tx.collectionPayout.update({ where: { id: row.id }, data: { status: "APPROVED", journalEntryId: e.id } });
    } else if (req.entityType === "CommissionCollection") {
      const row = await tx.commissionCollection.findUniqueOrThrow({ where: { id: req.entityId } });
      const pr = await tx.provider.findUniqueOrThrow({ where: { id: row.providerId } });
      const e = await postJournal(tx, { kind: "COMMISSION_COLLECTION", currency: row.currency, postedById: user.id,
        postings: [{ accountCode: accountCodes.platformCash(row.currency), amount: row.amount }, { accountCode: accountCodes.provider(pr.code, row.currency), amount: row.amount.neg() }] });
      await tx.commissionCollection.update({ where: { id: row.id }, data: { status: "APPROVED", journalEntryId: e.id } });
    } else if (req.entityType === "Settlement") {
      await tx.settlement.update({ where: { id: req.entityId }, data: { status: "APPROVED" } });
    } else if (req.entityType === "SuspenseRefund") {
      // TODO(faz-3): sağlayıcıya ödeme talimatı kuyruğa alınır
      await tx.bankStatementLine.update({ where: { id: req.entityId }, data: { status: "REFUNDED" } });
    } else if (req.entityType === "Refund") {
      await tx.refund.update({ where: { id: req.entityId }, data: { status: "APPROVED" } });
      // TODO(faz-2): sağlayıcıya iade çağrısı + iade yevmiye kaydı (kuyruk işçisi)
    }
  }
}
