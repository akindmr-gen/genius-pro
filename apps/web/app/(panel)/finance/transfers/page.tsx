"use client";
import { FormListPage } from "@/components/forms";
import { useI18n } from "@/lib/i18n";
const c = (k: string, tr: string, en: string, f?: any) => ({ k, h: { tr, en }, f });
export default function Page() {
  const tr = useI18n().locale === "tr";
  return <FormListPage title={tr ? "Bakiye transferleri" : "Balance transfers"} subtitle={tr ? "Aynı tür ve para birimindeki defter hesapları arasında transfer. Her transfer onaya düşer." : "Transfers between ledger accounts of the same type and currency. Every transfer needs approval."}
    form={{ title: tr ? "Yeni transfer" : "New transfer", path: "/finance/transfers", invalidate: ["approvals-count"], extra: { currency: "TRY" },
      fields: [{ k: "fromCode", tr: "Kaynak", en: "From", type: "account" }, { k: "toCode", tr: "Hedef", en: "To", type: "account" }, { k: "amount", tr: "Tutar", en: "Amount", type: "number" }, { k: "description", tr: "Açıklama", en: "Description" }] }}
    list="/finance/transfers" pick={(d) => d.requests}
    cols={[c("createdAt", "Oluşturulma", "Created", "date"), c("payload.fromCode", "Kaynak", "From", "mono"), c("payload.toCode", "Hedef", "To", "mono"), c("payload.amount", "Tutar", "Amount", "money"), c("payload.description", "Açıklama", "Description"), c("status", "Durum", "Status", "badge"), c("requestedBy.name", "Talep eden", "Requested by")]} />;
}
