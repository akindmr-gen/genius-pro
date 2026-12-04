"use client";
import { createContext, useContext, useEffect, useState } from "react";

export type Locale = "tr" | "en";
export type L = { tr: string; en: string };

const dict = {
  home: { tr: "Ana sayfa", en: "Home" },
  pendingApprovals: { tr: "Onay bekleyenler", en: "Pending approvals" },
  menu: { tr: "Menü", en: "Menu" },
  searchMenu: { tr: "Menüde ara", en: "Search menu" },
  collapse: { tr: "Menüyü daralt", en: "Collapse menu" },
  live: { tr: "Canlı", en: "Live" },
  upToDate: { tr: "Güncel", en: "Up to date" },
  dashSubtitle: { tr: "Tüm üye işyeri ve sağlayıcıların işlem, bakiye ve onay özeti.", en: "Transactions, balances and approvals across all merchants and providers." },
  period: { tr: "Dönem", en: "Period" },
  last24h: { tr: "Son 24 saat", en: "Last 24h" },
  last7d: { tr: "Son 7 gün", en: "Last 7 days" },
  last30d: { tr: "Son 30 gün", en: "Last 30 days" },
  custom: { tr: "Özel aralık", en: "Custom" },
  granularity: { tr: "Kırılım", en: "Granularity" },
  hourly: { tr: "Saatlik", en: "Hourly" },
  daily: { tr: "Günlük", en: "Daily" },
  merchant: { tr: "Üye işyeri", en: "Merchant" },
  provider: { tr: "Sağlayıcı", en: "Provider" },
  merchantGroup: { tr: "Üye işyeri grubu", en: "Merchant group" },
  providerGroup: { tr: "Sağlayıcı grubu", en: "Provider group" },
  all: { tr: "Tümü", en: "All" },
  allGroups: { tr: "Tüm gruplar", en: "All groups" },
  deposits: { tr: "Yatırımlar", en: "Deposits" },
  withdrawals: { tr: "Çekimler", en: "Withdrawals" },
  successRate: { tr: "Başarı oranı", en: "Success rate" },
  avgCompletion: { tr: "Ortalama tamamlanma", en: "Avg. completion" },
  refunds: { tr: "İadeler", en: "Refunds" },
  awaitingYou: { tr: "Sizi bekleyen onaylar", en: "Awaiting your approval" },
  vsPrev: { tr: "önceki döneme göre", en: "vs previous period" },
  succeeded: { tr: "başarılı", en: "succeeded" },
  amounts: { tr: "Tutarlar", en: "Amounts" },
  amountsNote: { tr: "Başarılı işlemlerin tutarları; her para birimi ayrı gösterilir (çevrim yapılmaz).", en: "Succeeded amounts per currency (no conversion)." },
  txCount: { tr: "İşlem adedi", en: "Transaction count" },
  txCountNote: { tr: "Dönem içinde oluşturulan işlemler, türe göre.", en: "Transactions created in period, by type." },
  successRateNote: { tr: "Sonuçlanan işlemler içinde başarılı olanların oranı.", en: "Share of concluded transactions that succeeded." },
  netAmount: { tr: "Başarılı tutar", en: "Succeeded amount" },
  methodDist: { tr: "Ödeme tipi dağılımı", en: "Payment method mix" },
  deposit: { tr: "Yatırım", en: "Deposit" },
  withdrawal: { tr: "Çekim", en: "Withdrawal" },
  apply: { tr: "Uygula", en: "Apply" },
  clear: { tr: "Temizle", en: "Clear" },
  refresh: { tr: "Yenile", en: "Refresh" },
  search: { tr: "Ara", en: "Search" },
  start: { tr: "Başlangıç", en: "Start" },
  end: { tr: "Bitiş", en: "End" },
  details: { tr: "Ayrıntılar", en: "Details" },
  noData: { tr: "Kayıt bulunamadı", en: "No records" },
  loading: { tr: "Yükleniyor…", en: "Loading…" },
  logout: { tr: "Çıkış", en: "Sign out" },
  login: { tr: "Giriş yap", en: "Sign in" },
  email: { tr: "E-posta", en: "Email" },
  password: { tr: "Şifre", en: "Password" },
  export: { tr: "Dışa aktar", en: "Export" },
  total: { tr: "Toplam", en: "Total" },
  approve: { tr: "Onayla", en: "Approve" },
  reject: { tr: "Reddet", en: "Reject" },
} satisfies Record<string, L>;

export type Key = keyof typeof dict;
const Ctx = createContext<{ locale: Locale; setLocale: (l: Locale) => void; t: (k: Key) => string; l: (v: L) => string }>(null!);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("tr");
  useEffect(() => { const s = localStorage.getItem("gp_locale"); if (s === "en" || s === "tr") setLocaleState(s); }, []);
  const setLocale = (l: Locale) => { localStorage.setItem("gp_locale", l); setLocaleState(l); document.documentElement.lang = l; };
  return <Ctx.Provider value={{ locale, setLocale, t: (k) => dict[k][locale], l: (v) => v[locale] }}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
