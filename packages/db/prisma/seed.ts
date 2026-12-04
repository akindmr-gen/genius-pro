/* Sahte (mock) örnek veri. Gerçek kişi, IBAN veya kurum verisi içermez. */
import { PrismaClient, Prisma, TransactionStatus, RiskStatus } from "@prisma/client";
import { faker } from "@faker-js/faker/locale/tr";
import bcrypt from "bcryptjs";
import { accountCodes, ensureLedgerAccount, postJournal, transactionPostings } from "../src/ledger";

const db = new PrismaClient();
faker.seed(42);
const D = (v: number | string) => new Prisma.Decimal(v);

export const PERMISSIONS: Record<string, string[]> = {
  dashboard: ["dashboard.read"],
  transactions: ["transactions.read", "transactions.update", "transactions.refund", "transactions.export"],
  merchants: ["merchants.read", "merchants.write", "merchants.fees"],
  providers: ["providers.read", "providers.write", "providers.accounts"],
  operations: ["operations.read", "operations.match", "operations.suspense"],
  finance: ["finance.read", "finance.adjust", "finance.transfer", "finance.settle"],
  reconciliation: ["recon.read", "recon.run", "reports.export"],
  risk: ["risk.read", "risk.write", "sanctions.review"],
  reference: ["reference.read", "reference.write"],
  users: ["users.read", "users.write", "audit.read"],
  integration: ["integration.read", "integration.write"],
  settings: ["settings.read", "settings.write"],
  approvals: ["approvals.decide"],
};

/** ISO 13616 mod-97 ile geçerli ama kurgusal TR IBAN üretir (banka kodu 99xxx: gerçek banka değil) */
function fakeIban(bankCode: string) {
  const bban = bankCode.padStart(5, "0") + "0" + faker.string.numeric(16);
  const rearranged = bban + "2927" + "00"; // T=29 R=27
  let rem = 0;
  for (const ch of rearranged) rem = (rem * 10 + Number(ch)) % 97;
  const check = String(98 - rem).padStart(2, "0");
  return `TR${check}${bban}`;
}

async function main() {
  // ── Yetkiler ve roller
  const allPerms = Object.entries(PERMISSIONS).flatMap(([group, keys]) => keys.map((key) => ({ key, group })));
  for (const p of allPerms) await db.permission.upsert({ where: { key: p.key }, update: {}, create: p });
  const perms = await db.permission.findMany();
  const roleDefs = [
    { key: "super_admin", name: "Süper yönetici", match: () => true },
    { key: "operator", name: "Operasyon", match: (k: string) => /^(dashboard|transactions|operations|merchants\.read|providers\.read|approvals)/.test(k) },
    { key: "finance", name: "Finans", match: (k: string) => /^(dashboard|finance|recon|reports|transactions\.read|approvals)/.test(k) },
    { key: "compliance", name: "Uyum / risk", match: (k: string) => /^(dashboard|risk|sanctions|transactions\.read|audit)/.test(k) },
    { key: "auditor", name: "Denetçi (salt okunur)", match: (k: string) => k.endsWith(".read") },
  ];
  for (const r of roleDefs) {
    const role = await db.role.upsert({ where: { key: r.key }, update: {}, create: { key: r.key, name: r.name, system: true } });
    for (const p of perms.filter((p) => r.match(p.key)))
      await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: role.id, permissionId: p.id } }, update: {}, create: { roleId: role.id, permissionId: p.id } });
  }

  const passwordHash = await bcrypt.hash("Admin123!", 10);
  const users = [
    { email: "admin@example.com", name: "Platform Yöneticisi", role: "super_admin" },
    { email: "ops@example.com", name: "Operasyon Kullanıcısı", role: "operator" },
    { email: "finance@example.com", name: "Finans Kullanıcısı", role: "finance" },
    { email: "compliance@example.com", name: "Uyum Kullanıcısı", role: "compliance" },
  ];
  for (const u of users) {
    const role = await db.role.findUniqueOrThrow({ where: { key: u.role } });
    await db.user.upsert({
      where: { email: u.email },
      update: {},
      create: { email: u.email, name: u.name, passwordHash, roles: { create: { roleId: role.id } } },
    });
  }

  // ── Referans verileri (kurgusal bankalar)
  await db.country.createMany({ data: [
    { code: "TR", name: "Türkiye", currency: "TRY" }, { code: "DE", name: "Almanya", currency: "EUR" },
    { code: "GB", name: "Birleşik Krallık", currency: "GBP" }, { code: "US", name: "ABD", currency: "USD" },
  ], skipDuplicates: true });
  await db.ibanRule.createMany({ data: [
    { countryCode: "TR", length: 26, pattern: "^TR\\d{24}$" }, { countryCode: "DE", length: 22, pattern: "^DE\\d{20}$" },
    { countryCode: "GB", length: 22, pattern: "^GB\\d{2}[A-Z]{4}\\d{14}$" },
  ], skipDuplicates: true });
  const bankNames = ["Örnek Bank", "Demo Katılım", "Test Yatırım Bankası", "Mavi Bank", "Anadolu Demo Bank"];
  const banks = [];
  for (let i = 0; i < bankNames.length; i++) {
    const code = String(99001 + i);
    const bank = await db.bank.upsert({ where: { code }, update: {}, create: { code, name: bankNames[i], swift: `DEMO${i}TRIS` } });
    await db.bankBranch.createMany({ data: [1, 2, 3].map((n) => ({ bankId: bank.id, code: String(n).padStart(4, "0"), name: `${faker.location.city()} Şubesi`, city: faker.location.city() })), skipDuplicates: true });
    banks.push(bank);
  }
  await db.cardBin.createMany({ data: [
    { bin: "999901", scheme: "VISA", type: "CREDIT", issuer: "Örnek Bank", country: "TR" },
    { bin: "999902", scheme: "MASTERCARD", type: "DEBIT", issuer: "Mavi Bank", country: "TR" },
  ], skipDuplicates: true });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (const [quote, rate] of [["USD", 0.0235], ["EUR", 0.0218], ["GBP", 0.0185]] as const)
    await db.fxRate.upsert({ where: { base_quote_asOf: { base: "TRY", quote, asOf: today } }, update: {}, create: { base: "TRY", quote, rate: D(rate), source: "seed", asOf: today } });
  await db.holiday.createMany({ data: [
    { countryCode: "TR", date: new Date("2027-01-01"), name: "Yılbaşı" },
    { countryCode: "TR", date: new Date("2027-04-23"), name: "Ulusal Egemenlik ve Çocuk Bayramı" },
    { countryCode: "TR", date: new Date("2027-05-19"), name: "Gençlik ve Spor Bayramı" },
  ], skipDuplicates: true });
  await db.sanctionsList.upsert({ where: { source: "DEMO" }, update: {}, create: { source: "DEMO", entries: { create: [
    { name: "Ornek Yaptirimli Kisi", aliases: ["O. Yaptirimli"], country: "XX" },
    { name: "Test Sanctioned Entity", aliases: [], country: "XX" },
  ] } } });

  // ── Ödeme altyapıları ve sağlayıcılar
  const rails = await Promise.all([
    ["BANK_TRANSFER", "Havale / EFT"], ["FAST", "FAST"], ["CARD", "Kart"], ["WALLET", "Dijital cüzdan"],
  ].map(([key, name]) => db.paymentRail.upsert({ where: { key }, update: {}, create: { key, name } })));
  const pGroup = await db.providerGroup.upsert({ where: { name: "Birincil" }, update: {}, create: { name: "Birincil" } });
  const providers = [];
  for (const [i, name] of ["Alfa Ödeme", "Beta Pay", "Gama Finans", "Delta PSP"].entries()) {
    const code = `PRV${i + 1}`;
    const p = await db.provider.upsert({ where: { code }, update: {}, create: {
      code, name, railId: rails[i % rails.length].id, groups: { create: { groupId: pGroup.id } },
      connections: { create: { name: "Üretim", baseUrl: `https://sandbox.${code.toLowerCase()}.example`, credentialsEnc: "enc:v1:demo" } },
    } });
    const hasAccounts = (await db.providerAccount.count({ where: { providerId: p.id } })) > 0;
    for (let a = 0; a < (hasAccounts ? 0 : 3); a++) {
      const bank = banks[(i + a) % banks.length];
      await db.providerAccount.create({ data: { providerId: p.id, bankId: bank.id, holderName: `${name} A.Ş.`, iban: fakeIban(bank.code), dailyLimit: D(2_000_000) } });
    }
    if (!hasAccounts) await db.collateral.create({ data: { providerId: p.id, currency: "TRY", amount: D(500_000), commissionPercent: D(1.25) } });
    await ensureLedgerAccount(db, accountCodes.provider(code, "TRY"), { name: `${name} nakit`, type: "ASSET", ownerType: "PROVIDER", ownerId: p.id, currency: "TRY" });
    providers.push(p);
  }

  // ── Üye işyerleri
  const mGroups = await Promise.all(["Standart", "Kurumsal"].map((name) => db.merchantGroup.upsert({ where: { name }, update: {}, create: { name } })));
  const merchants = [];
  for (let i = 0; i < 8; i++) {
    const code = `M${String(i + 1).padStart(3, "0")}`;
    const name = `${faker.company.name()}`;
    const m = await db.merchant.upsert({ where: { code }, update: {}, create: {
      code, name, legalName: `${name} Ltd. Şti.`, taxNo: faker.string.numeric(10), kycStatus: i < 6 ? "VERIFIED" : "IN_REVIEW",
      groupId: mGroups[i % 2].id,
      fees: { create: [{ txType: "DEPOSIT", percent: D(2.5) }, { txType: "WITHDRAWAL", percent: D(1.0), fixed: D(5) }] },
      domains: { create: { domain: `shop${i + 1}.example.com`, verified: true } },
    } });
    await ensureLedgerAccount(db, accountCodes.merchant(code, "TRY"), { name: `${name} bakiye`, type: "LIABILITY", ownerType: "MERCHANT", ownerId: m.id, currency: "TRY" });
    merchants.push(m);
  }
  await ensureLedgerAccount(db, accountCodes.feeRevenue("TRY"), { name: "Komisyon geliri", type: "REVENUE", ownerType: "PLATFORM", currency: "TRY" });
  await ensureLedgerAccount(db, "PLATFORM:CASH:TRY", { name: "Platform banka hesabı", type: "ASSET", ownerType: "PLATFORM", currency: "TRY" });
  await ensureLedgerAccount(db, accountCodes.suspense("TRY"), { name: "Askıdaki paralar", type: "LIABILITY", ownerType: "PLATFORM", currency: "TRY" });

  // ── İşlemler (son 30 gün)
  if ((await db.transaction.count()) === 0) {
    const accounts = await db.providerAccount.findMany();
    const now = Date.now();
    const statusPool: TransactionStatus[] = ["SUCCEEDED", "SUCCEEDED", "SUCCEEDED", "SUCCEEDED", "SUCCEEDED", "SUCCEEDED", "FAILED", "EXPIRED", "PENDING", "CANCELLED"];
    for (let n = 0; n < 1500; n++) {
      const isDeposit = Math.random() < 0.88;
      const merchant = faker.helpers.arrayElement(merchants);
      const provider = faker.helpers.arrayElement(providers);
      const account = faker.helpers.arrayElement(accounts.filter((a) => a.providerId === provider.id));
      const createdAt = new Date(now - Math.random() * 30 * 86400_000);
      const ageMin = (now - createdAt.getTime()) / 60000;
      let status = faker.helpers.arrayElement(statusPool);
      if (status === "PENDING" && ageMin > 60) status = "EXPIRED";
      const amount = D(faker.number.int({ min: 100, max: isDeposit ? 25_000 : 60_000 }));
      const fee = amount.mul(isDeposit ? 0.025 : 0.01).add(isDeposit ? 0 : 5).toDecimalPlaces(2);
      const risk: RiskStatus = Math.random() < 0.03 ? "REVIEW" : "ALLOWED";
      const tx = await db.transaction.create({ data: {
        type: isDeposit ? "DEPOSIT" : "WITHDRAWAL", status, riskStatus: risk, riskScore: risk === "REVIEW" ? 70 : faker.number.int({ min: 0, max: 30 }),
        amount, feeAmount: status === "SUCCEEDED" ? fee : D(0), merchantId: merchant.id, providerId: provider.id, accountId: account.id,
        merchantRef: `MR-${faker.string.alphanumeric(10).toUpperCase()}`, providerRef: `PR-${faker.string.alphanumeric(8).toUpperCase()}`,
        customerName: faker.person.fullName(), customerIban: fakeIban(faker.helpers.arrayElement(banks).code), customerRef: `U${faker.string.numeric(6)}`,
        paymentMethod: faker.helpers.arrayElement(["BANK_TRANSFER", "BANK_TRANSFER", "FAST", "CARD"]),
        createdAt, updatedAt: createdAt, expiresAt: new Date(createdAt.getTime() + 30 * 60000),
        completedAt: status === "SUCCEEDED" ? new Date(createdAt.getTime() + faker.number.int({ min: 20, max: 300 }) * 1000) : null,
        events: { create: [
          { toStatus: "CREATED", source: "merchant", createdAt },
          ...(status !== "PENDING" ? [{ fromStatus: "CREATED" as const, toStatus: status, source: "provider", createdAt: new Date(createdAt.getTime() + 60000) }] : []),
        ] },
      } });
      if (status === "SUCCEEDED") {
        await postJournal(db, {
          kind: tx.type, currency: "TRY", transactionId: tx.id, effectiveAt: tx.completedAt!,
          postings: transactionPostings({ type: tx.type, amount, fee, currency: "TRY", merchantCode: merchant.code, providerCode: provider.code }),
        });
      }
    }
  }


  // ── Çekim denemeleri ve çekim iadeleri
  if ((await db.payoutAttempt.count()) === 0) {
    const wds = await db.transaction.findMany({ where: { type: "WITHDRAWAL" }, select: { id: true, status: true, providerId: true, createdAt: true } });
    const reasons = ["Hesap kapalı", "Alıcı adı uyuşmuyor", "Zaman aşımı", "Limit aşıldı"];
    for (const w of wds) {
      const n = faker.number.int({ min: 1, max: 3 });
      for (let a = 1; a <= n; a++) {
        const last = a === n;
        await db.payoutAttempt.create({ data: {
          transactionId: w.id, attempt: a, providerId: w.providerId!, createdAt: new Date(w.createdAt.getTime() + a * 60000),
          status: last ? (w.status === "SUCCEEDED" ? "SUCCEEDED" : w.status === "FAILED" ? "FAILED" : "SENT") : faker.helpers.arrayElement(["REJECTED", "TIMEOUT"]),
          reason: last && w.status === "SUCCEEDED" ? null : faker.helpers.arrayElement(reasons),
        } });
      }
    }
    for (const w of (await db.transaction.findMany({ where: { type: "WITHDRAWAL", status: "SUCCEEDED" }, take: 6 }))) {
      const matched = faker.helpers.arrayElement([D(0), w.amount.div(2).toDecimalPlaces(2), w.amount]);
      await db.payoutRefund.create({ data: { transactionId: w.id, amount: w.amount, matched, status: matched.isZero() ? "AWAITING_FUNDS" : matched.eq(w.amount) ? "MATCHED" : "PARTIAL" } });
    }
  }


  // ── Banka hareketleri, eşleştirme önerileri, askı ve istisnalar
  if ((await db.bankStatementLine.count()) === 0) {
    const deps = await db.transaction.findMany({ where: { type: "DEPOSIT", status: { in: ["SUCCEEDED", "EXPIRED"] }, accountId: { not: null } }, take: 60, orderBy: { createdAt: "desc" } });
    for (const [i, t] of deps.entries()) {
      const kind = i % 6; // 0-2 eşleşmiş, 3 öneri, 4 eşleşmemiş, 5 askı
      const line = await db.bankStatementLine.create({ data: {
        accountId: t.accountId!, bookedAt: new Date(t.createdAt.getTime() + 90_000), amount: kind === 4 ? t.amount.add(13) : t.amount, currency: t.currency,
        counterName: kind === 5 ? faker.person.fullName() : t.customerName, counterIban: t.customerIban, description: kind === 5 ? "Açıklamasız havale" : `Ödeme ${t.merchantRef}`,
        externalRef: `BNK-${faker.string.alphanumeric(10).toUpperCase()}`, category: "INCOMING_TRANSFER",
        status: kind <= 2 ? "MATCHED" : kind === 3 ? "SUGGESTED" : kind === 4 ? "UNMATCHED" : "SUSPENSE",
      } });
      if (kind <= 3) await db.statementMatch.create({ data: { lineId: line.id, transactionId: t.id, score: kind <= 2 ? 100 : faker.number.int({ min: 62, max: 88 }), confirmed: kind <= 2 } });
      if (kind === 4) await db.reconException.create({ data: { kind: "AMOUNT_MISMATCH", refType: "BankStatementLine", refId: line.id, detail: { expected: t.amount.toString(), actual: line.amount.toString(), transactionId: t.id, severity: "warning", currency: t.currency } } });
    }
    const wd = await db.transaction.findFirst({ where: { type: "WITHDRAWAL", status: "SUCCEEDED" } });
    if (wd) await db.reconException.create({ data: { kind: "MISSING_IN_BANK", refType: "Transaction", refId: wd.id, detail: { amount: wd.amount.toString(), severity: "critical", currency: wd.currency } } });
  }

  // ── Onay şemaları, ayarlar, zamanlanmış görevler
  await db.approvalScheme.createMany({ skipDuplicates: true, data: [
    { key: "withdrawal.large", name: "Yüksek tutarlı çekim", requiredCount: 2, thresholdAmt: D(50_000), roleKeys: ["finance", "super_admin"] },
    { key: "finance.adjustment", name: "Bakiye düzeltmesi", requiredCount: 2, roleKeys: ["finance", "super_admin"] },
    { key: "merchant.fee_change", name: "Ücret değişikliği", requiredCount: 1, roleKeys: ["super_admin"] },
  ] });
  const settings: [string, string, Prisma.InputJsonValue][] = [
    ["general.platformName", "general", "Genius Pro"],
    ["general.timezone", "general", "Europe/Istanbul"],
    ["payment.deposit.expiryMinutes", "timeouts", 30],
    ["payment.withdrawal.proofTimeoutMinutes", "timeouts", 120],
    ["payment.listMaxDays", "payment", 92],
    ["risk.reviewScoreThreshold", "risk", 60],
    ["risk.blockScoreThreshold", "risk", 90],
  ];
  for (const [key, group, value] of settings) await db.setting.upsert({ where: { key }, update: {}, create: { key, group, value } });
  await db.scheduledJob.createMany({ skipDuplicates: true, data: [
    { key: "transactions.expire", cron: "*/1 * * * *" }, { key: "webhooks.retry", cron: "*/1 * * * *" },
    { key: "fx.refresh", cron: "0 * * * *" }, { key: "sanctions.refresh", cron: "0 3 * * *" }, { key: "integrity.check", cron: "0 4 * * *" },
  ] });
  await db.riskRule.createMany({ skipDuplicates: true, data: [
    { key: "velocity.customer.1h", name: "Müşteri başına saatlik işlem sayısı", expression: { metric: "customer_tx_count_1h", op: ">", value: 5 }, action: "REVIEW", score: 40 },
    { key: "amount.high", name: "Yüksek tutar", expression: { field: "amount", op: ">", value: 50000 }, action: "REVIEW", score: 30 },
    { key: "sanctions.hit", name: "Yaptırım listesi eşleşmesi", expression: { check: "sanctions", minScore: 85 }, action: "BLOCKED", score: 100 },
  ] });

  console.log("Seed tamamlandı:", { tx: await db.transaction.count(), journal: await db.journalEntry.count() });
}

main().finally(() => db.$disconnect());
