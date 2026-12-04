import type { L } from "./i18n";
import type { Field } from "@/components/forms";
import {
  ArrowLeftRight, Store, Landmark, Inbox, Wallet, LineChart, ShieldCheck, Globe, Users, Code2, Settings, type LucideIcon,
} from "lucide-react";

export type Fmt = "money" | "date" | "badge" | "mono" | "bool" | "iban" | "json" | "list";
export interface Col { k: string; h: L; f?: Fmt; cur?: string }
export interface Page {
  slug: string;
  label: L;
  perm?: string;
  /** Genel tablo sayfası için API uç noktası; yoksa sayfa özel bileşenle ya da "yakında" olarak gösterilir */
  endpoint?: string;
  paged?: boolean;
  cols?: Col[];
  custom?: boolean;
  /** Satıra tıklanınca gidilecek detay yolu öneki */
  detail?: string;
  /** Liste üstünde oluşturma formu */
  create?: { title: L; path: string; fields: Field[] };
  /** Boolean sütunu anahtar olarak düzenlenir: PATCH path(:id) { [field]: !value } */
  toggle?: { field: string; path: string; method?: "PATCH" };
  /** Satır içi değer düzenleme (ayarlar, şema): PUT/PATCH path(:id) */
  edit?: { field: string; path: string; method: "PUT" | "PATCH"; as: "json" | "number"; idKey?: string; bodyKey?: string };
  /** Satır işlemleri */
  actions?: { label: L; path: string; method: "POST" | "PATCH"; body?: Record<string, unknown>; when?: (r: any) => boolean }[];
}
export interface Group { key: string; label: L; icon: LucideIcon; pages: Page[] }

const c = (k: string, tr: string, en: string, f?: Fmt): Col => ({ k, h: { tr, en }, f });
const code = c("code", "Kod", "Code", "mono");
const name = c("name", "Ad", "Name");
const created = c("createdAt", "Oluşturma", "Created", "date");
const status = c("status", "Durum", "Status", "badge");
const prov = c("provider.name", "Sağlayıcı", "Provider");

export const NAV: Group[] = [
  { key: "tx", label: { tr: "İşlemler", en: "Transactions" }, icon: ArrowLeftRight, pages: [
    { slug: "transactions", label: { tr: "İşlemler", en: "Transactions" }, perm: "transactions.read", custom: true },
    { slug: "transactions/analysis", label: { tr: "İşlem analizi", en: "Analysis" }, perm: "transactions.read" },
    { slug: "transactions/withdrawal-tracking", label: { tr: "Çekim takibi", en: "Withdrawal tracking" }, perm: "transactions.read", endpoint: "/payouts", paged: true,
      cols: [created, c("number", "Çekim", "Payout", "mono"), c("merchant", "Üye işyeri", "Merchant"), c("paymentMethod", "Tip", "Type"), c("amount", "Tutar", "Amount", "money"), c("provider", "Sağlayıcı", "Provider"), c("attempts", "Deneme", "Attempts"), c("lastAttemptStatus", "Son deneme", "Last attempt", "badge"), status, c("reason", "Neden", "Reason")] },
    { slug: "transactions/withdrawal-refunds", label: { tr: "Çekim iadeleri", en: "Withdrawal refunds" }, perm: "transactions.read", endpoint: "/payout-refunds",
      cols: [c("createdAt", "Talep zamanı", "Requested", "date"), c("transaction.number", "Çekim", "Payout", "mono"), c("transaction.merchant.name", "Üye işyeri", "Merchant"), c("amount", "Tutar", "Amount", "money"), c("matched", "Eşleşen", "Matched", "money"), c("remaining", "Kalan", "Remaining", "money"), status] },
  ] },
  { key: "merchants", label: { tr: "Üye işyerleri", en: "Merchants" }, icon: Store, pages: [
    { slug: "merchants", label: { tr: "Üye işyerleri", en: "Merchants" }, perm: "merchants.read", endpoint: "/merchants", paged: true, detail: "/merchant/",
      cols: [code, name, c("group.name", "Grup", "Group"), c("kycStatus", "KYC", "KYC", "badge"), status, c("_count.transactions", "İşlem", "Tx"), created] },
    { slug: "merchants/fees", label: { tr: "Ücretler", en: "Fees" }, perm: "merchants.read", endpoint: "/merchant-fees",
      cols: [c("merchant.name", "Üye işyeri", "Merchant"), c("txType", "Tür", "Type", "badge"), c("percent", "Oran %", "Rate %", "mono"), c("fixed", "Sabit", "Fixed", "money"), c("validFrom", "Geçerlilik", "Valid from", "date")] },
    { slug: "merchants/domains", label: { tr: "Dönüş alan adları", en: "Return domains" }, perm: "merchants.read", endpoint: "/merchant-domains",
      cols: [c("merchant.name", "Üye işyeri", "Merchant"), c("domain", "Alan adı", "Domain", "mono"), c("verified", "Doğrulandı", "Verified", "bool"), created] },
  ] },
  { key: "providers", label: { tr: "Sağlayıcılar", en: "Providers" }, icon: Landmark, pages: [
    { slug: "providers", label: { tr: "Sağlayıcılar", en: "Providers" }, perm: "providers.read", endpoint: "/providers", detail: "/provider/",
      cols: [code, name, c("rail.name", "Altyapı", "Rail"), status, c("_count.accounts", "Hesap", "Accounts"), c("_count.transactions", "İşlem", "Tx")] },
    { slug: "providers/connections", label: { tr: "Bağlantılar", en: "Connections" }, perm: "providers.read", endpoint: "/provider-connections",
      cols: [prov, name, c("baseUrl", "Adres", "Base URL", "mono"), c("active", "Aktif", "Active", "bool"), c("lastHealthAt", "Son kontrol", "Last check", "date")] },
    { slug: "providers/accounts", label: { tr: "Hesaplar", en: "Accounts" }, perm: "providers.read", endpoint: "/provider-accounts",
      cols: [prov, c("holderName", "Hesap sahibi", "Holder"), c("bank.name", "Banka", "Bank"), c("iban", "IBAN", "IBAN", "iban"), c("currency", "PB", "Cur"), c("dailyLimit", "Günlük limit", "Daily limit", "money"), status] },
    { slug: "providers/gateway-logs", label: { tr: "Ağ geçidi kayıtları", en: "Gateway logs" }, perm: "providers.read", endpoint: "/gateway-logs", paged: true,
      cols: [c("provider.code", "Sağlayıcı", "Provider", "mono"), c("direction", "Yön", "Dir"), c("endpoint", "Uç nokta", "Endpoint", "mono"), c("statusCode", "HTTP", "HTTP"), c("durationMs", "ms", "ms"), created] },
    { slug: "providers/collateral", label: { tr: "Teminat ve komisyon", en: "Collateral & commission" }, perm: "providers.read", endpoint: "/collaterals",
      cols: [prov, c("amount", "Teminat", "Collateral", "money"), c("commissionPercent", "Komisyon %", "Commission %", "mono"), created] },
    { slug: "providers/withdrawal-requests", label: { tr: "Sağlayıcı çekim talepleri", en: "Provider withdrawals" }, perm: "providers.read", endpoint: "/provider-withdrawal-requests",
      cols: [prov, c("amount", "Tutar", "Amount", "money"), status, created] },
    { slug: "providers/contacts", label: { tr: "Ortak rehber", en: "Contacts" }, perm: "providers.read", endpoint: "/provider-contacts",
      cols: [prov, name, c("role", "Görev", "Role"), c("email", "E-posta", "Email")] },
    { slug: "providers/rails", label: { tr: "Ödeme altyapıları", en: "Payment rails" }, perm: "providers.read", endpoint: "/payment-rails",
      cols: [c("key", "Anahtar", "Key", "mono"), name, c("_count.providers", "Sağlayıcı", "Providers")] },
  ] },
  { key: "ops", label: { tr: "Operasyon", en: "Operations" }, icon: Inbox, pages: [
    { slug: "operations/live", label: { tr: "Canlı izleme", en: "Live monitor" }, perm: "operations.read" },
    { slug: "operations/matching", label: { tr: "Hareket eşleştirme önerileri", en: "Match suggestions" }, perm: "operations.read" },
    { slug: "operations/deposit-acceptance", label: { tr: "Yatırım kabulü", en: "Deposit acceptance" }, perm: "operations.read" },
    { slug: "operations/exceptions", label: { tr: "İstisnalar", en: "Exceptions" }, perm: "operations.read" },
    { slug: "operations/suspense", label: { tr: "Askıdaki paralar", en: "Suspense funds" }, perm: "operations.read" },
  ] },
  { key: "finance", label: { tr: "Finans", en: "Finance" }, icon: Wallet, pages: [
    { slug: "finance/balances", label: { tr: "Bakiyeler", en: "Balances" }, perm: "finance.read", endpoint: "/finance/balances",
      cols: [c("code", "Defter hesabı", "Ledger account", "mono"), name, c("type", "Tür", "Type", "badge"), c("balance", "Bakiye", "Balance", "money"), c("held", "Bloke", "Held", "money"), c("available", "Kullanılabilir", "Available", "money")] },
    { slug: "finance/journal", label: { tr: "Defter kayıtları", en: "Ledger entries" }, perm: "finance.read", endpoint: "/finance/journal", paged: true,
      cols: [created, c("kind", "Tür", "Kind", "badge"), c("transaction.number", "İşlem no", "Tx #", "mono"), c("postings", "Kayıtlar", "Postings", "list"), c("description", "Açıklama", "Description")] },
    { slug: "finance/holds", label: { tr: "Bakiye blokeleri", en: "Balance holds" }, perm: "finance.read", endpoint: "/finance/holds",
      cols: [c("account.code", "Hesap", "Account", "mono"), c("amount", "Tutar", "Amount", "money"), c("reason", "Neden", "Reason"), created, c("releasedAt", "Çözülme", "Released", "date")] },
    { slug: "finance/transfers", label: { tr: "Bakiye transferleri", en: "Balance transfers" }, perm: "finance.read" },
    { slug: "finance/collections", label: { tr: "Tahsilat çekimleri", en: "Collection payouts" }, perm: "finance.read" },
    { slug: "finance/commission", label: { tr: "Komisyon tahsilatı", en: "Commission collection" }, perm: "finance.read" },
    { slug: "finance/settlements", label: { tr: "Hesaplaşmalar", en: "Settlements" }, perm: "finance.read", endpoint: "/finance/settlements",
      cols: [c("ownerType", "Taraf", "Party"), c("periodStart", "Başlangıç", "From", "date"), c("periodEnd", "Bitiş", "To", "date"), c("gross", "Brüt", "Gross", "money"), c("fees", "Ücret", "Fees", "money"), c("net", "Net", "Net", "money"), status] },
    { slug: "finance/adjustments", label: { tr: "Düzeltmeler", en: "Adjustments" }, perm: "finance.read" },
    { slug: "finance/stuck", label: { tr: "Takılan muhasebe adımları", en: "Stuck ledger steps" }, perm: "finance.read", endpoint: "/finance/stuck-steps",
      cols: [c("step", "Adım", "Step", "mono"), c("error", "Hata", "Error"), c("attempts", "Deneme", "Attempts"), created] },
  ] },
  { key: "recon", label: { tr: "Mutabakat ve raporlar", en: "Reconciliation & reports" }, icon: LineChart, pages: [
    { slug: "recon/periods", label: { tr: "Mutabakat dönemleri", en: "Recon periods" }, perm: "recon.read" },
    { slug: "recon/provider-reports", label: { tr: "Sağlayıcı raporları", en: "Provider reports" }, perm: "recon.read" },
    { slug: "recon/exports", label: { tr: "Dışa aktarımlar", en: "Exports" }, perm: "recon.read" },
    { slug: "recon/integrity", label: { tr: "Bütünlük kontrolleri", en: "Integrity checks" }, perm: "recon.read" },
    { slug: "recon/archive", label: { tr: "Arşiv", en: "Archive" }, perm: "recon.read", custom: true },
  ] },
  { key: "rules", label: { tr: "Kurallar ve risk", en: "Rules & risk" }, icon: ShieldCheck, pages: [
    { slug: "rules/routing", label: { tr: "Yönlendirme kuralları", en: "Routing rules" }, perm: "risk.read", endpoint: "/rules/routing",
      create: { title: { tr: "Yeni kural", en: "New rule" }, path: "/rules/routing", fields: [{ k: "name", tr: "Ad", en: "Name" }, { k: "priority", tr: "Öncelik", en: "Priority", type: "number" }, { k: "conditions", tr: "Koşullar (JSON: type, method, merchantGroupId, amountMin, amountMax)", en: "Conditions (JSON)", type: "json" }, { k: "targets", tr: "Hedefler (JSON: [{providerId, weight}])", en: "Targets (JSON)", type: "json" }] },
      toggle: { field: "active", path: "/rules/routing/:id" },
      cols: [c("priority", "Öncelik", "Priority"), name, c("conditions", "Koşullar", "Conditions", "json"), c("targets", "Hedefler", "Targets", "json"), c("active", "Aktif", "Active", "bool")] },
    { slug: "rules/risk", label: { tr: "Risk kuralları", en: "Risk rules" }, perm: "risk.read", endpoint: "/rules/risk",
      toggle: { field: "active", path: "/rules/risk/:id" }, edit: { field: "score", path: "/rules/risk/:id", method: "PATCH", as: "number" },
      cols: [c("key", "Anahtar", "Key", "mono"), name, c("expression", "İfade", "Expression", "json"), c("action", "Aksiyon", "Action", "badge"), c("score", "Puan", "Score"), c("active", "Aktif", "Active", "bool")] },
    { slug: "rules/sanctions", label: { tr: "Yaptırım taraması", en: "Sanctions screening" }, perm: "risk.read", endpoint: "/rules/sanctions-lists",
      cols: [c("source", "Liste", "List", "mono"), c("_count.entries", "Kayıt", "Entries"), c("updatedAt", "Güncelleme", "Updated", "date")] },
    { slug: "rules/screenings", label: { tr: "Tarama sonuçları", en: "Screening results" }, perm: "risk.read", endpoint: "/rules/screenings",
      actions: [
        { label: { tr: "Eşleşme doğru", en: "Confirm match" }, path: "/rules/sanctions/:id/review", method: "POST", body: { decision: "CONFIRMED" }, when: (r) => r.decision === "POTENTIAL" },
        { label: { tr: "Yanlış pozitif", en: "False positive" }, path: "/rules/sanctions/:id/review", method: "POST", body: { decision: "FALSE_POSITIVE" }, when: (r) => r.decision === "POTENTIAL" },
      ],
      cols: [created, c("subjectName", "Taranan ad", "Subject"), c("score", "Benzerlik", "Similarity"), c("decision", "Karar", "Decision", "badge"), c("transactionId", "İşlem", "Tx", "mono")] },
  ] },
  { key: "ref", label: { tr: "Referans verileri", en: "Reference data" }, icon: Globe, pages: [
    { slug: "reference/banks", label: { tr: "Bankalar ve şubeler", en: "Banks & branches" }, perm: "reference.read", endpoint: "/reference/banks",
      cols: [code, name, c("swift", "SWIFT", "SWIFT", "mono"), c("branches", "Şubeler", "Branches", "list")] },
    { slug: "reference/bins", label: { tr: "Kart BIN'leri", en: "Card BINs" }, perm: "reference.read", endpoint: "/reference/bins",
      cols: [c("bin", "BIN", "BIN", "mono"), c("scheme", "Şema", "Scheme"), c("type", "Tür", "Type"), c("issuer", "İhraççı", "Issuer"), c("country", "Ülke", "Country")] },
    { slug: "reference/iban-rules", label: { tr: "IBAN kuralları", en: "IBAN rules" }, perm: "reference.read", endpoint: "/reference/iban-rules",
      cols: [c("countryCode", "Ülke", "Country", "mono"), c("length", "Uzunluk", "Length"), c("pattern", "Desen", "Pattern", "mono")] },
    { slug: "reference/fx", label: { tr: "Döviz kurları", en: "FX rates" }, perm: "reference.read", endpoint: "/reference/fx",
      cols: [c("base", "Baz", "Base", "mono"), c("quote", "Karşı", "Quote", "mono"), c("rate", "Kur", "Rate", "mono"), c("source", "Kaynak", "Source"), c("asOf", "Tarih", "As of", "date")] },
    { slug: "reference/holidays", label: { tr: "Tatil günleri", en: "Holidays" }, perm: "reference.read", endpoint: "/reference/holidays",
      cols: [c("countryCode", "Ülke", "Country", "mono"), c("date", "Tarih", "Date", "date"), name] },
    { slug: "reference/countries", label: { tr: "Ülkeler", en: "Countries" }, perm: "reference.read", endpoint: "/reference/countries",
      cols: [c("code", "Kod", "Code", "mono"), name, c("currency", "PB", "Currency", "mono")] },
  ] },
  { key: "users", label: { tr: "Kullanıcılar ve erişim", en: "Users & access" }, icon: Users, pages: [
    { slug: "users", label: { tr: "Platform kullanıcıları", en: "Platform users" }, perm: "users.read", endpoint: "/users",
      create: { title: { tr: "Yeni kullanıcı (geçici şifre bir kez gösterilir)", en: "New user (temporary password shown once)" }, path: "/users", fields: [{ k: "email", tr: "E-posta", en: "Email" }, { k: "name", tr: "Ad soyad", en: "Name" }, { k: "roleKey", tr: "Rol", en: "Role", type: "select", options: ["super_admin", "operator", "finance", "compliance", "auditor"] }, { k: "merchantId", tr: "Üye işyeri (opsiyonel)", en: "Merchant (optional)", type: "merchant" }] },
      actions: [
        { label: { tr: "Devre dışı bırak", en: "Disable" }, path: "/users/:id", method: "PATCH", body: { status: "DISABLED" }, when: (r) => r.status === "ACTIVE" },
        { label: { tr: "Etkinleştir", en: "Enable" }, path: "/users/:id", method: "PATCH", body: { status: "ACTIVE" }, when: (r) => r.status !== "ACTIVE" },
        { label: { tr: "2FA sıfırla", en: "Reset 2FA" }, path: "/users/:id", method: "PATCH", body: { resetTotp: true } },
      ],
      cols: [name, c("email", "E-posta", "Email"), c("roles", "Roller", "Roles", "list"), status, c("lastLoginAt", "Son giriş", "Last login", "date")] },
    { slug: "users/activity", label: { tr: "Kullanıcı aktivitesi", en: "User activity" }, perm: "users.read", endpoint: "/user-activity",
      cols: [c("user.name", "Kullanıcı", "User"), c("action", "Eylem", "Action", "mono"), c("path", "Sayfa", "Path", "mono"), created] },
    { slug: "users/audit", label: { tr: "Denetim kaydı", en: "Audit log" }, perm: "audit.read", endpoint: "/audit-logs", paged: true,
      cols: [created, c("actor.name", "Kullanıcı", "Actor"), c("action", "Eylem", "Action", "mono"), c("entityType", "Varlık", "Entity"), c("entityId", "Kimlik", "ID", "mono"), c("hash", "Hash", "Hash", "mono")] },
    { slug: "users/roles", label: { tr: "Roller ve izinler", en: "Roles & permissions" }, perm: "users.read", endpoint: "/roles",
      cols: [c("key", "Anahtar", "Key", "mono"), name, c("_count.users", "Kullanıcı", "Users"), c("permissions", "İzinler", "Permissions", "list")] },
  ] },
  { key: "integration", label: { tr: "Entegrasyon ve sistem", en: "Integration & system" }, icon: Code2, pages: [
    { slug: "integration/apps", label: { tr: "API uygulamaları", en: "API apps" }, perm: "integration.read", endpoint: "/integration/apps",
      create: { title: { tr: "Yeni API uygulaması (anahtar bir kez gösterilir)", en: "New API app (key shown once)" }, path: "/integration/apps", fields: [{ k: "merchantId", tr: "Üye işyeri", en: "Merchant", type: "merchant" }, { k: "name", tr: "Ad", en: "Name" }, { k: "ipAllowlist", tr: "İzinli IP'ler (virgülle)", en: "Allowed IPs (comma)", type: "list" }] },
      toggle: { field: "active", path: "/integration/apps/:id" },
      cols: [name, c("id", "Kimlik", "ID", "mono"), c("merchant.name", "Üye işyeri", "Merchant"), c("keyPrefix", "Anahtar öneki", "Key prefix", "mono"), c("lastUsedAt", "Son kullanım", "Last used", "date"), c("scopes", "Kapsamlar", "Scopes", "list"), c("active", "Aktif", "Active", "bool")] },
    { slug: "integration/requests", label: { tr: "API istek kaydı", en: "API request log" }, perm: "integration.read", endpoint: "/integration/requests",
      cols: [created, c("method", "Yöntem", "Method", "mono"), c("path", "Yol", "Path", "mono"), c("statusCode", "HTTP", "HTTP"), c("durationMs", "ms", "ms")] },
    { slug: "integration/webhook-endpoints", label: { tr: "Webhook uç noktaları", en: "Webhook endpoints" }, perm: "integration.read", endpoint: "/integration/webhook-endpoints",
      create: { title: { tr: "Yeni uç nokta (imza sırrı bir kez gösterilir)", en: "New endpoint (signing secret shown once)" }, path: "/integration/webhook-endpoints", fields: [{ k: "appId", tr: "API uygulama kimliği", en: "API app ID" }, { k: "url", tr: "HTTPS adresi", en: "HTTPS URL" }, { k: "events", tr: "Olaylar (virgülle, * = tümü)", en: "Events (comma, * = all)", type: "list" }] },
      toggle: { field: "active", path: "/integration/webhook-endpoints/:id" },
      cols: [c("app.merchant.name", "Üye işyeri", "Merchant"), c("app.name", "Uygulama", "App"), c("url", "Adres", "URL", "mono"), c("events", "Olaylar", "Events", "list"), c("_count.deliveries", "Gönderim", "Deliveries"), c("active", "Aktif", "Active", "bool")] },
    { slug: "integration/webhooks", label: { tr: "Teslim edilemeyen webhook'lar", en: "Failed webhooks" }, perm: "integration.read", endpoint: "/integration/webhooks/failed",
      actions: [{ label: { tr: "Yeniden dene", en: "Retry" }, path: "/integration/webhooks/:id/retry", method: "POST" }],
      cols: [c("endpoint.url", "Adres", "URL", "mono"), c("event", "Olay", "Event", "mono"), c("attempts", "Deneme", "Attempts"), c("lastStatus", "Son HTTP", "Last HTTP"), c("nextRetryAt", "Sonraki deneme", "Next retry", "date")] },
    { slug: "integration/email", label: { tr: "E-posta kayıtları", en: "Email log" }, perm: "integration.read", endpoint: "/integration/notifications?channel=EMAIL",
      cols: [c("recipient", "Alıcı", "Recipient"), c("subject", "Konu", "Subject"), status, created] },
    { slug: "integration/telegram", label: { tr: "Telegram bildirimleri", en: "Telegram notifications" }, perm: "integration.read", endpoint: "/integration/notifications?channel=TELEGRAM",
      cols: [c("recipient", "Alıcı", "Recipient"), c("body", "Mesaj", "Message"), status, created] },
    { slug: "integration/file-scans", label: { tr: "Dosya taramaları", en: "File scans" }, perm: "integration.read", endpoint: "/integration/file-scans",
      cols: [c("fileName", "Dosya", "File"), c("sha256", "SHA-256", "SHA-256", "mono"), c("result", "Sonuç", "Result", "badge"), created] },
    { slug: "integration/jobs", label: { tr: "Zamanlanmış görevler", en: "Scheduled jobs" }, perm: "integration.read", endpoint: "/integration/jobs", toggle: { field: "active", path: "/integration/jobs/:id" },
      cols: [c("key", "Görev", "Job", "mono"), c("cron", "Zamanlama", "Cron", "mono"), c("active", "Aktif", "Active", "bool"), c("lastRunAt", "Son çalışma", "Last run", "date"), c("lastOk", "Başarılı", "OK", "bool")] },
  ] },
  { key: "settings", label: { tr: "Ayarlar", en: "Settings" }, icon: Settings, pages: [
    { slug: "account/security", label: { tr: "Hesap güvenliği (2FA)", en: "Account security (2FA)" }, custom: true },
    { slug: "settings", label: { tr: "Tüm ayarlar", en: "All settings" }, perm: "settings.read", endpoint: "/settings",
      edit: { field: "value", path: "/settings/:id", method: "PUT", as: "json" },
      cols: [c("key", "Anahtar", "Key", "mono"), c("group", "Grup", "Group", "badge"), c("value", "Değer", "Value", "json"), c("updatedAt", "Güncelleme", "Updated", "date")] },
    { slug: "settings/approval-schemes", label: { tr: "Onay şemaları", en: "Approval schemes" }, perm: "settings.read", endpoint: "/approval-schemes",
      toggle: { field: "active", path: "/approval-schemes/:id" }, edit: { field: "requiredCount", path: "/approval-schemes/:id", method: "PATCH", as: "number" },
      cols: [c("key", "Anahtar", "Key", "mono"), name, c("requiredCount", "Gerekli onay", "Required"), c("thresholdAmt", "Eşik", "Threshold", "money"), c("roleKeys", "Roller", "Roles", "list"), c("active", "Aktif", "Active", "bool")] },
  ] },
];

export const ALL_PAGES = NAV.flatMap((g) => g.pages.map((p) => ({ ...p, group: g })));
export const findPage = (slug: string) => ALL_PAGES.find((p) => p.slug === slug);
