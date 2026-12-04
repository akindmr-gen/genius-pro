import { Injectable } from "@nestjs/common";
import { Prisma } from "@gp/db";
import { PrismaService } from "../common/prisma.service";

export function validIban(iban: string, rule?: { length: number; pattern: string } | null) {
  const s = iban.replace(/\s/g, "").toUpperCase();
  if (rule && (s.length !== rule.length || !new RegExp(rule.pattern).test(s))) return false;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(s)) return false;
  const re = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of re) {
    const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of v) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

/** Yönlendirme: önceliğe göre ilk eşleşen kural; hedefler arasında ağırlıklı seçim; günlük limiti dolmayan aktif hesap */
@Injectable()
export class RoutingService {
  constructor(private readonly db: PrismaService) {}

  private matches(c: any, ctx: { amount: number; method: string; merchantGroupId: string | null; type: string }) {
    if (c.type && c.type !== ctx.type) return false;
    if (c.method && c.method !== ctx.method) return false;
    if (c.merchantGroupId && c.merchantGroupId !== ctx.merchantGroupId) return false;
    if (c.amountMin != null && ctx.amount < c.amountMin) return false;
    if (c.amountMax != null && ctx.amount > c.amountMax) return false;
    return true;
  }

  async route(ctx: { amount: Prisma.Decimal; method: string; merchantGroupId: string | null; type: "DEPOSIT" | "WITHDRAWAL" }) {
    const c = { ...ctx, amount: Number(ctx.amount) };
    const rules = await this.db.routingRule.findMany({ where: { active: true }, orderBy: { priority: "asc" } });
    const rule = rules.find((r) => this.matches(r.conditions, c));
    let candidates: { providerId: string; weight: number }[] = rule ? (rule.targets as any) : (await this.db.provider.findMany({ where: { status: "ACTIVE" } })).map((p) => ({ providerId: p.id, weight: 1 }));
    const active = await this.db.provider.findMany({ where: { id: { in: candidates.map((x) => x.providerId) }, status: "ACTIVE" }, select: { id: true } });
    candidates = candidates.filter((x) => active.some((a) => a.id === x.providerId));
    const start = new Date(); start.setHours(0, 0, 0, 0);
    while (candidates.length) {
      const total = candidates.reduce((s, x) => s + x.weight, 0);
      let r = Math.random() * total;
      const pick = candidates.find((x) => (r -= x.weight) <= 0) ?? candidates[0];
      const accounts = await this.db.providerAccount.findMany({ where: { providerId: pick.providerId, status: "ACTIVE" } });
      for (const a of accounts.sort(() => Math.random() - 0.5)) {
        if (ctx.type === "WITHDRAWAL" || !a.dailyLimit) return { providerId: pick.providerId, account: a, ruleId: rule?.id };
        const used = await this.db.transaction.aggregate({ where: { accountId: a.id, type: "DEPOSIT", status: { in: ["PENDING", "SUCCEEDED", "PROCESSING"] }, createdAt: { gte: start } }, _sum: { amount: true } });
        if ((used._sum.amount ?? new Prisma.Decimal(0)).add(ctx.amount).lte(a.dailyLimit)) return { providerId: pick.providerId, account: a, ruleId: rule?.id };
      }
      candidates = candidates.filter((x) => x !== pick);
    }
    return null;
  }
}
