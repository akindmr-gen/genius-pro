"use client";
import { FormListPage } from "@/components/forms";
import { useI18n } from "@/lib/i18n";
const c = (k: string, tr: string, en: string, f?: any) => ({ k, h: { tr, en }, f });
export default function Page() {
  const tr = useI18n().locale === "tr";
  return <FormListPage title={tr ? "Tahsilat çekimleri" : "Collection payouts"} subtitle={tr ? "Üye işyerinin kullanılabilir bakiyesinin kendi banka hesabına ödenmesi. KYC onaylı ve aktif üye işyerleri için, onaylı." : "Paying out a merchant's available balance to its own bank account. Active, KYC-verified merchants only; requires approval."}
    form={{ title: tr ? "Yeni tahsilat çekimi" : "New payout", path: "/finance/collection-payouts", invalidate: ["approvals-count"],
      fields: [{ k: "merchantId", tr: "Üye işyeri", en: "Merchant", type: "merchant" }, { k: "providerId", tr: "Ödeyecek sağlayıcı", en: "Paying provider", type: "provider" }, { k: "amount", tr: "Tutar", en: "Amount", type: "number" }, { k: "toIban", tr: "Alıcı IBAN", en: "Beneficiary IBAN" }, { k: "note", tr: "Not", en: "Note" }] }}
    list="/finance/collection-payouts"
    cols={[c("createdAt", "Oluşturulma", "Created", "date"), c("merchant.name", "Üye işyeri", "Merchant"), c("provider.name", "Sağlayıcı", "Provider"), c("amount", "Tutar", "Amount", "money"), c("toIban", "Alıcı IBAN", "IBAN", "iban"), c("status", "Durum", "Status", "badge")]} />;
}
