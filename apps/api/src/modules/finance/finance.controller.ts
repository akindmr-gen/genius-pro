import { BadRequestException, Body, Controller, Get, Post, Query } from "@nestjs/common";
import { Prisma, postJournal } from "@gp/db";
import { z } from "zod";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AuthUser, CurrentUser, RequirePerms } from "../../common/auth";
import { pageSchema, paged, parse } from "../../common/pagination";

@Controller("finance")
export class FinanceController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  /** Bakiyeler: defter görünümünden; yükümlülük hesapları kullanıcıya pozitif gösterilir */
  @Get("balances")
  @RequirePerms("finance.read")
  async balances() {
    const rows = await this.db.$queryRaw<any[]>`
      SELECT b.*, a.name, a.type FROM "LedgerBalance" b JOIN "LedgerAccount" a ON a.id = b."accountId" ORDER BY b.code`;
    return rows.map((r) => {
      const sign = r.type === "ASSET" || r.type === "EXPENSE" ? 1 : -1;
      const balance = new Prisma.Decimal(r.balance).mul(sign);
      const held = new Prisma.Decimal(r.held);
      return { ...r, balance: balance.toFixed(2), held: held.toFixed(2), available: balance.sub(held).toFixed(2) };
    });
  }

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

  @Get("settlements")
  @RequirePerms("finance.read")
  settlements() { return this.db.settlement.findMany({ orderBy: { createdAt: "desc" } }); }

  @Get("stuck-steps")
  @RequirePerms("finance.read")
  stuck() { return this.db.stuckLedgerStep.findMany({ where: { resolvedAt: null }, orderBy: { createdAt: "desc" } }); }

  /** Hesaplar arası transfer (aynı para birimi). Büyük tutarlar onaya düşer. */
  @Post("transfers")
  @RequirePerms("finance.transfer")
  async transfer(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ fromCode: z.string(), toCode: z.string(), amount: z.coerce.number().positive(), currency: z.string().length(3), description: z.string().min(3) }), body);
    if (p.fromCode === p.toCode) throw new BadRequestException("same_account");
    const amt = new Prisma.Decimal(p.amount);
    const entry = await this.db.$transaction((tx) => postJournal(tx, { kind: "TRANSFER", currency: p.currency, description: p.description, postedById: user.id,
      postings: [{ accountCode: p.fromCode, amount: amt }, { accountCode: p.toCode, amount: amt.neg() }] }));
    await this.audit.log({ actorId: user.id, action: "finance.transfer", entityType: "JournalEntry", entityId: entry.id, after: p });
    return entry;
  }

  /** Düzeltme kaydı: her zaman dört göz onayına gider, onaylanınca deftere işlenir */
  @Post("adjustments")
  @RequirePerms("finance.adjust")
  async adjust(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const p = parse(z.object({ accountCode: z.string(), counterCode: z.string(), amount: z.coerce.number(), currency: z.string().length(3), reason: z.string().min(5) }), body);
    const scheme = await this.db.approvalScheme.findUniqueOrThrow({ where: { key: "finance.adjustment" } });
    const req = await this.db.approvalRequest.create({ data: { schemeId: scheme.id, entityType: "Adjustment", entityId: "new", payload: p, requestedById: user.id } });
    await this.audit.log({ actorId: user.id, action: "finance.adjustment.request", entityType: "ApprovalRequest", entityId: req.id, after: p });
    return req;
  }
}
