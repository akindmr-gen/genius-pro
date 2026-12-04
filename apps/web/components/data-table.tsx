"use client";
import type { Col } from "@/lib/nav";
import { fmtDate, fmtIban, fmtMoney } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Badge, cx } from "./ui";

export const get = (o: any, path: string) => path.split(".").reduce((v, k) => (v == null ? v : v[k]), o);

export function renderCell(v: any, col: Col, locale: string) {
  if (v == null || v === "") return <span className="text-muted">—</span>;
  const loc = locale === "tr" ? "tr-TR" : "en-GB";
  switch (col.f) {
    case "money": return <span className="num whitespace-nowrap">{fmtMoney(v, col.cur ?? "TRY", loc)}</span>;
    case "date": return <span className="whitespace-nowrap">{fmtDate(v, loc)}</span>;
    case "badge": return <Badge value={String(v)} />;
    case "mono": return <span className="num text-[12px]">{String(v).length > 30 ? String(v).slice(0, 14) + "…" : String(v)}</span>;
    case "iban": return <span className="num whitespace-nowrap text-[12px]">{fmtIban(v)}</span>;
    case "bool": return <Badge value={v ? "✓" : "✗"} t={v ? "ok" : "muted"} />;
    case "json": return <code className="block max-w-xs truncate text-[11px] text-muted">{JSON.stringify(v)}</code>;
    case "list": {
      const arr: any[] = Array.isArray(v) ? v : [];
      const text = (x: any) => typeof x === "string" ? x : x.role?.name ?? x.permission?.key ?? x.name ?? (x.account ? `${x.account.code} ${x.amount}` : JSON.stringify(x));
      return <div className="flex max-w-md flex-wrap gap-1">{arr.slice(0, 6).map((x, i) => <span key={i} className="rounded bg-white/5 px-1.5 py-0.5 text-[11px]">{text(x)}</span>)}{arr.length > 6 && <span className="text-[11px] text-muted">+{arr.length - 6}</span>}</div>;
    }
    default: return String(v);
  }
}

export function DataTable({ cols, rows, loading, onRow, extra }: { cols: Col[]; rows: any[]; loading?: boolean; onRow?: (r: any) => void; extra?: (r: any) => React.ReactNode }) {
  const { l, t, locale } = useI18n();
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-line text-[11px] uppercase tracking-wide text-muted">
            {cols.map((c) => <th key={c.k} className="px-4 py-3 font-semibold whitespace-nowrap">{l(c.h)}</th>)}
            {extra && <th />}
          </tr>
        </thead>
        <tbody>
          {loading && <tr><td colSpan={cols.length + (extra ? 1 : 0)} className="px-4 py-10 text-center text-muted">{t("loading")}</td></tr>}
          {!loading && rows.length === 0 && <tr><td colSpan={cols.length + (extra ? 1 : 0)} className="px-4 py-10 text-center text-muted">{t("noData")}</td></tr>}
          {rows.map((r, i) => (
            <tr key={r.id ?? r.code ?? r.key ?? i} onClick={() => onRow?.(r)} className={cx("border-b border-line/60 last:border-0 hover:bg-white/[0.025]", onRow && "cursor-pointer")}>
              {cols.map((c) => <td key={c.k} className="px-4 py-2.5 align-top">{renderCell(get(r, c.k), c, locale)}</td>)}
              {extra && <td className="px-4 py-2 align-top whitespace-nowrap" onClick={(e) => e.stopPropagation()}>{extra(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const { t } = useI18n();
  return (
    <div className="mt-3 flex items-center justify-between text-[12px] text-muted">
      <span>{t("total")}: <b className="text-text">{total.toLocaleString()}</b></span>
      <div className="flex items-center gap-2">
        <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-md border border-line px-2 py-1 disabled:opacity-40">‹</button>
        <span className="num">{page} / {pages}</span>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="rounded-md border border-line px-2 py-1 disabled:opacity-40">›</button>
      </div>
    </div>
  );
}
