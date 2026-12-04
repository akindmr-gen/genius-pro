import { Prisma, PrismaClient } from "@prisma/client";

type Tx = Prisma.TransactionClient | PrismaClient;

export interface PostingInput {
  accountCode: string;
  /** pozitif = borç, negatif = alacak */
  amount: Prisma.Decimal | number | string;
}

/** Hesap yoksa oluşturur; kod biçimi OWNER:ID:CURRENCY[:SUB] */
export async function ensureLedgerAccount(
  db: Tx,
  code: string,
  init: { name: string; type: Prisma.LedgerAccountCreateInput["type"]; ownerType: string; ownerId?: string | null; currency: string },
) {
  return db.ledgerAccount.upsert({ where: { code }, update: {}, create: { code, ...init } });
}

/**
 * Dengeli yevmiye kaydı atar. Toplam sıfır değilse hata fırlatır
 * (veritabanında da ertelenmiş kısıtla ayrıca korunur).
 */
export async function postJournal(
  db: Tx,
  input: { kind: string; currency: string; description?: string; transactionId?: string; postedById?: string; effectiveAt?: Date; postings: PostingInput[] },
) {
  const sum = input.postings.reduce((s, p) => s.add(new Prisma.Decimal(p.amount)), new Prisma.Decimal(0));
  if (!sum.isZero()) throw new Error(`Unbalanced journal: ${sum.toString()}`);
  const accounts = await db.ledgerAccount.findMany({ where: { code: { in: input.postings.map((p) => p.accountCode) } } });
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  return db.journalEntry.create({
    data: {
      kind: input.kind,
      description: input.description,
      transactionId: input.transactionId,
      postedById: input.postedById,
      effectiveAt: input.effectiveAt,
      createdAt: input.effectiveAt,
      postings: {
        create: input.postings.map((p) => {
          const acc = byCode.get(p.accountCode);
          if (!acc) throw new Error(`Unknown ledger account ${p.accountCode}`);
          if (acc.currency !== input.currency) throw new Error(`Currency mismatch on ${p.accountCode}`);
          return { accountId: acc.id, amount: new Prisma.Decimal(p.amount), currency: input.currency, createdAt: input.effectiveAt };
        }),
      },
    },
  });
}

export const accountCodes = {
  merchant: (merchantCode: string, cur: string) => `MERCHANT:${merchantCode}:${cur}`,
  provider: (providerCode: string, cur: string) => `PROVIDER:${providerCode}:${cur}`,
  feeRevenue: (cur: string) => `PLATFORM:FEES:${cur}`,
  suspense: (cur: string) => `PLATFORM:SUSPENSE:${cur}`,
  platformCash: (cur: string) => `PLATFORM:CASH:${cur}`,
};

/** Başarılı yatırım / çekim için standart kayıt şablonu */
export function transactionPostings(t: { type: "DEPOSIT" | "WITHDRAWAL"; amount: Prisma.Decimal; fee: Prisma.Decimal; currency: string; merchantCode: string; providerCode: string }): PostingInput[] {
  const m = accountCodes.merchant(t.merchantCode, t.currency);
  const p = accountCodes.provider(t.providerCode, t.currency);
  const f = accountCodes.feeRevenue(t.currency);
  if (t.type === "DEPOSIT") {
    // Sağlayıcıdaki nakit artar; üye işyerine borcumuz (net) ve komisyon geliri oluşur.
    return [
      { accountCode: p, amount: t.amount },
      { accountCode: m, amount: t.amount.sub(t.fee).neg() },
      { accountCode: f, amount: t.fee.neg() },
    ];
  }
  // Çekim: üye işyerine borcumuz azalır (tutar + komisyon), sağlayıcıdaki nakit azalır.
  return [
    { accountCode: m, amount: t.amount.add(t.fee) },
    { accountCode: p, amount: t.amount.neg() },
    { accountCode: f, amount: t.fee.neg() },
  ];
}
