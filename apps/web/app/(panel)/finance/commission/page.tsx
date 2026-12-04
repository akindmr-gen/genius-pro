"use client";
import { FormListPage } from "@/components/forms";
import { DataTable } from "@/components/data-table";
import { useI18n } from "@/lib/i18n";
const c = (k: string, tr: string, en: string, f?: any) => ({ k, h: { tr, en }, f });
export default function Page() {
  const tr = useI18n().locale === "tr";
  return <FormListPage title={tr ? "Komisyon tahsilatı" : "Commission collection"} subtitle={tr ? "Kazanılan komisyonun sağlayıcıdaki hesaptan platform hesabına alınması (onaylı)." : "Moving earned commission from provider-held funds to the platform account (requires approval)."}
    form={{ title: tr ? "Yeni tahsilat" : "New collection", path: "/finance/commission-collections", invalidate: [],
      fields: [{ k: "providerId", tr: "Sağlayıcı", en: "Provider", type: "provider" }, { k: "amount", tr: "Tutar", en: "Amount", type: "number" }, { k: "note", tr: "Not", en: "Note" }] }}
    list="/finance/commission-collections" pick={(d) => d.rows}
    cols={[c("createdAt", "Oluşturulma", "Created", "date"), c("provider.name", "Sağlayıcı", "Provider"), c("amount", "Tutar", "Amount", "money"), c("note", "Not", "Note"), c("status", "Durum", "Status", "badge")]}>
    {(d) => d && <DataTable rows={d.summary} cols={[c("provider.name", "Sağlayıcı", "Provider"), c("earned", "Kazanılan", "Earned", "money"), c("collected", "Tahsil edilen/talep", "Collected/requested", "money"), c("uncollected", "Tahsil edilmemiş", "Uncollected", "money")]} />}
  </FormListPage>;
}
