import { Injectable } from "@nestjs/common";
import { Prisma, RiskStatus } from "@gp/db";
import { PrismaService } from "../common/prisma.service";

const norm = (s: string) => s.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const bigrams = (s: string) => { const out = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) { const b = s.slice(i, i + 2); out.set(b, (out.get(b) ?? 0) + 1); } return out; };
/** Sørensen–Dice benzerliği (0-100); kelime sırasından bağımsız olması için kelimeler sıralanır */
export function nameSimilarity(a: string, b: string) {
  const x = norm(a).split(" ").sort().join(" ");
  const y = norm(b).split(" ").sort().join(" ");
  if (!x || !y) return 0;
  if (x === y) return 100;
  const A = bigrams(x), B = bigrams(y);
  let inter = 0;
  for (const [k, v] of A) inter += Math.min(v, B.get(k) ?? 0);
  const total = [...A.values()].reduce((s, v) => s + v, 0) + [...B.values()].reduce((s, v) => s + v, 0);
  return Math.round((200 * inter) / total);
}

export interface RiskInput { id?: string; type: "DEPOSIT" | "WITHDRAWAL"; amount: Prisma.Decimal; customerName: string; customerRef?: string | null; customerIban?: string | null; merchantId: string }
type Hit = { rule: string; score: number; action: RiskStatus; detail?: unknown };

@Injectable()
export class RiskService {
  constructor(private readonly db: PrismaService) {}

  /** Yaptırım listesi taraması: en iyi eşleşmeyi döndürür */
  async screen(name: string) {
    const entries = await this.db.sanctionsEntry.findMany({ select: { id: true, name: true, aliases: true } });
    let best = { entryId: null as string | null, score: 0, matched: "" };
    for (const e of entries) for (const n of [e.name, ...e.aliases]) {
      const s = nameSimilarity(name, n);
      if (s > best.score) best = { entryId: e.id, score: s, matched: n };
    }
    return best;
  }

  private async metric(key: string, t: RiskInput) {
    const since = (min: number) => new Date(Date.now() - min * 60000);
    switch (key) {
      case "customer_tx_count_1h":
        return t.customerRef ? this.db.transaction.count({ where: { merchantId: t.merchantId, customerRef: t.customerRef, createdAt: { gte: since(60) } } }) : 0;
      case "iban_distinct_customers_24h": {
        if (!t.customerIban) return 0;
        const r = await this.db.transaction.findMany({ where: { customerIban: t.customerIban, createdAt: { gte: since(1440) } }, distinct: ["customerRef"], select: { customerRef: true } });
        return r.length;
      }
      default: return 0;
    }
  }

  private cmp(a: number, op: string, b: number) {
    return op === ">" ? a > b : op === ">=" ? a >= b : op === "<" ? a < b : op === "<=" ? a <= b : op === "==" ? a === b : false;
  }

  /** Kuralları değerlendirir, yaptırım taraması yapar, sonucu kaydeder (transactionId varsa) */
  async assess(t: RiskInput) {
    const [rules, reviewAt, blockAt] = await Promise.all([
      this.db.riskRule.findMany({ where: { active: true } }),
      this.setting("risk.reviewScoreThreshold", 60),
      this.setting("risk.blockScoreThreshold", 90),
    ]);
    const hits: Hit[] = [];
    let screening: Awaited<ReturnType<RiskService["screen"]>> | null = null;
    for (const r of rules) {
      const e = r.expression as any;
      if (e.check === "sanctions") {
        screening ??= await this.screen(t.customerName);
        if (screening.score >= (e.minScore ?? 85)) hits.push({ rule: r.key, score: r.score, action: r.action, detail: screening });
      } else if (e.field === "amount" && this.cmp(Number(t.amount), e.op, Number(e.value))) {
        hits.push({ rule: r.key, score: r.score, action: r.action });
      } else if (e.metric) {
        const v = await this.metric(e.metric, t);
        if (this.cmp(v, e.op, Number(e.value))) hits.push({ rule: r.key, score: r.score, action: r.action, detail: { [e.metric]: v } });
      }
    }
    screening ??= await this.screen(t.customerName);
    const score = Math.min(100, hits.reduce((s, h) => s + h.score, 0));
    const decision: RiskStatus = hits.some((h) => h.action === "BLOCKED") || score >= blockAt ? "BLOCKED" : hits.some((h) => h.action === "REVIEW") || score >= reviewAt ? "REVIEW" : "ALLOWED";
    if (t.id) {
      await this.db.riskAssessment.create({ data: { transactionId: t.id, score, decision, hits: hits as any } });
      await this.db.screeningResult.create({ data: { transactionId: t.id, subjectName: t.customerName, matchedEntryId: screening.entryId, score: screening.score, decision: screening.score >= 85 ? "POTENTIAL" : "CLEAR" } });
    }
    return { score, decision, hits, screening };
  }

  private async setting(key: string, def: number) {
    const s = await this.db.setting.findUnique({ where: { key } });
    return s ? Number(s.value) : def;
  }
}
