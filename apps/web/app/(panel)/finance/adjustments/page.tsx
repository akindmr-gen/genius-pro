"use client";
import { FormListPage } from "@/components/forms";
import { useI18n } from "@/lib/i18n";
const c = (k: string, tr: string, en: string, f?: any) => ({ k, h: { tr, en }, f });
export default function Page() {
  const tr = useI18n().locale === "tr";
  return <FormListPage title={tr ? "Düzeltmeler" : "Adjustments"} subtitle={tr ? "Deftere elle düzeltme kaydı. İki ayrı kişinin onayı gerekir; kayıt silinmez, ters kayıtla düzeltilir." : "Manual ledger corrections. Need two approvers; entries are never deleted, only reversed."}
    form={{ title: tr ? "Yeni düzeltme" : "New adjustment", path: "/finance/adjustments", invalidate: [], extra: { currency: "TRY" },
      fields: [{ k: "accountCode", tr: "Hesap (borç)", en: "Account (debit)", type: "account" }, { k: "counterCode", tr: "Karşı hesap (alacak)", en: "Counter (credit)", type: "account" }, { k: "amount", tr: "Tutar", en: "Amount", type: "number" }, { k: "reason", tr: "Gerekçe", en: "Reason" }] }}
    list="/finance/adjustments"
    cols={[c("createdAt", "Talep", "Requested", "date"), c("payload.accountCode", "Hesap", "Account", "mono"), c("payload.counterCode", "Karşı hesap", "Counter", "mono"), c("payload.amount", "Tutar", "Amount", "money"), c("payload.reason", "Gerekçe", "Reason"), c("requestedBy.name", "Talep eden", "Requested by"), c("decisions", "Kararlar", "Decisions", "list"), c("status", "Durum", "Status", "badge")]} />;
}
