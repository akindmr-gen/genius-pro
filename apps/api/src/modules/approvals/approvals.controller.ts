import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, Post, Query } from "@nestjs/common";
import { Prisma, postJournal } from "@gp/db";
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
      if (!approve) return tx.approvalRequest.update({ where: { id }, data: { status: "REJECTED", resolvedAt: new Date() } });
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
    } else if (req.entityType === "SuspenseRefund") {
      // TODO(faz-3): sağlayıcıya ödeme talimatı kuyruğa alınır
      await tx.bankStatementLine.update({ where: { id: req.entityId }, data: { status: "REFUNDED" } });
    } else if (req.entityType === "Refund") {
      await tx.refund.update({ where: { id: req.entityId }, data: { status: "APPROVED" } });
      // TODO(faz-2): sağlayıcıya iade çağrısı + iade yevmiye kaydı (kuyruk işçisi)
    }
  }
}
