"use client";
import clsx from "clsx";

export const cx = clsx;

export function Card({ className, children, title, subtitle, actions }: { className?: string; children?: React.ReactNode; title?: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className={cx("rounded-xl border border-line bg-panel", className)}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-4 px-4 pt-4">
          <div>
            {title && <h3 className="text-[13px] font-semibold">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-[11.5px] text-muted">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

const tone: Record<string, string> = {
  ok: "bg-ok/12 text-ok ring-ok/25", bad: "bg-bad/12 text-bad ring-bad/25", warn: "bg-warn/12 text-warn ring-warn/25",
  info: "bg-dep/12 text-dep ring-dep/25", muted: "bg-white/5 text-muted ring-white/10", violet: "bg-wd/12 text-wd ring-wd/25",
};
const statusTone: Record<string, keyof typeof tone> = {
  SUCCEEDED: "ok", MATCHED: "ok", CLEAR: "ok", FALSE_POSITIVE: "ok", CONFIRMED: "bad", POTENTIAL: "warn", ACTIVE: "ok", VERIFIED: "ok", ALLOWED: "ok", APPROVED: "ok", CLEAN: "ok",
  FAILED: "bad", BLOCKED: "bad", REJECTED: "bad", CLOSED: "bad", INFECTED: "bad",
  PENDING: "warn", PARTIAL: "warn", AWAITING_FUNDS: "warn", SENT: "warn", TIMEOUT: "warn", PROCESSING: "warn", AWAITING_PROOF: "warn", REVIEW: "warn", IN_REVIEW: "warn", UNKNOWN: "warn", SUSPENDED: "warn",
  EXPIRED: "muted", CANCELLED: "muted", CREATED: "muted", NOT_CHECKED: "muted",
  REFUNDED: "violet", RETURNED: "violet", WITHDRAWAL: "violet", DEPOSIT: "info",
};
export function Badge({ value, t }: { value: string; t?: keyof typeof tone }) {
  return <span className={cx("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset whitespace-nowrap", tone[t ?? statusTone[value] ?? "muted"])}>{value}</span>;
}

export function Button({ className, variant = "ghost", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "outline" }) {
  return <button {...p} className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition disabled:opacity-50",
    variant === "primary" && "bg-brand text-black hover:bg-brand/90", variant === "outline" && "border border-line hover:bg-white/5", variant === "ghost" && "hover:bg-white/5", className)} />;
}

export function Input({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx("h-8 rounded-lg border border-line bg-panel-2 px-2.5 text-[12.5px] outline-none placeholder:text-muted/70 focus:border-brand/60", className)} />;
}

export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx("h-8 rounded-lg border border-line bg-panel-2 px-2 text-[12.5px] outline-none focus:border-brand/60", className)}>{children}</select>;
}

export function Radio({ checked, onChange, label, disabled }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <label className={cx("inline-flex cursor-pointer items-center gap-1.5 text-[12.5px]", disabled && "cursor-not-allowed opacity-40")}>
      <span className={cx("grid size-3.5 place-items-center rounded-full border", checked ? "border-brand" : "border-muted/60")}>{checked && <span className="size-1.5 rounded-full bg-brand" />}</span>
      <input type="radio" className="hidden" checked={checked} onChange={onChange} disabled={disabled} />{label}
    </label>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-[15px] font-semibold">{title}</h1>{subtitle && <p className="mt-1 text-muted">{subtitle}</p>}</div>
      {children}
    </div>
  );
}
