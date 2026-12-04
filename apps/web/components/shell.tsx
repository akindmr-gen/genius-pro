"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, CheckCircle2, ChevronDown, Home, LogOut, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { NAV } from "@/lib/nav";
import { useI18n } from "@/lib/i18n";
import { api, getToken } from "@/lib/api";
import { cx } from "./ui";

interface Me { id: string; name: string; email: string; permissions: string[] }

function Logo({ collapsed }: { collapsed: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-4 h-14">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <defs><linearGradient id="gp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#14b8a6" /><stop offset="1" stopColor="#6366f1" /></linearGradient></defs>
        <path d="M16 2 28 9v14l-12 7L4 23V9z" fill="url(#gp)" />
        <path d="M20.5 12.5A6 6 0 1 0 22 16h-5" stroke="#0a0f1a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      </svg>
      {!collapsed && <span className="text-[14px] font-semibold tracking-tight">Genius<span className="text-brand"> Pro</span></span>}
    </Link>
  );
}

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const i = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(i); }, []);
  if (!now) return null;
  const f = (o: Intl.DateTimeFormatOptions) => now.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", ...o });
  return <span className="num text-[12px] text-muted">{f({ day: "2-digit", month: "2-digit", year: "numeric" })} <b className="text-text">{f({ hour: "2-digit", minute: "2-digit", second: "2-digit" })}</b> TSİ</span>;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { t, l, locale, setLocale } = useI18n();
  const path = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [filter, setFilter] = useState("");
  const activeGroup = NAV.find((g) => g.pages.some((p) => path === `/${p.slug}` || path.startsWith(`/${p.slug}/`)))?.key;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => { if (activeGroup) setOpen((o) => ({ ...o, [activeGroup]: true })); }, [activeGroup]);
  useEffect(() => { if (!getToken()) router.replace("/login"); }, [router]);

  const me = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/auth/me"), enabled: typeof window !== "undefined" && !!getToken() });
  const approvals = useQuery({ queryKey: ["approvals-count"], queryFn: () => api<number>("/approvals/count"), refetchInterval: 30_000, enabled: !!me.data });
  const perms = useMemo(() => new Set(me.data?.permissions ?? []), [me.data]);

  const groups = NAV.map((g) => ({ ...g, pages: g.pages.filter((p) => (!p.perm || perms.has(p.perm)) && (!filter || l(p.label).toLocaleLowerCase(locale).includes(filter.toLocaleLowerCase(locale)))) }))
    .filter((g) => g.pages.length);

  const initials = me.data?.name.split(" ").map((s) => s[0]).slice(0, 2).join("") ?? "··";

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className={cx("flex shrink-0 flex-col border-r border-line bg-panel transition-all", collapsed ? "w-16" : "w-64")}>
        <Logo collapsed={collapsed} />
        {!collapsed && (
          <div className="px-3 pb-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 size-4 text-muted" />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("searchMenu")} className="h-8 w-full rounded-lg bg-panel-2 pl-8 pr-2 text-[12.5px] outline-none placeholder:text-muted" />
            </div>
          </div>
        )}
        <nav className="flex-1 overflow-y-auto px-2 pb-4">
          <NavLink href="/" active={path === "/"} icon={<Home className="size-4" />} label={t("home")} collapsed={collapsed} />
          <NavLink href="/approvals" active={path === "/approvals"} icon={<CheckCircle2 className="size-4" />} label={`${t("pendingApprovals")} (${approvals.data ?? 0})`} collapsed={collapsed} />
          {!collapsed && <div className="mt-4 mb-1 px-3 text-[10.5px] font-semibold uppercase tracking-wider text-muted">{t("menu")}</div>}
          {groups.map((g) => {
            const isOpen = open[g.key] || !!filter;
            const Icon = g.icon;
            return (
              <div key={g.key} className="mt-0.5">
                <button onClick={() => (collapsed ? setCollapsed(false) : setOpen((o) => ({ ...o, [g.key]: !isOpen })))}
                  className={cx("flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12.5px] hover:bg-white/5", activeGroup === g.key && "text-brand")} title={l(g.label)}>
                  <Icon className="size-4 shrink-0" />
                  {!collapsed && <><span className="flex-1">{l(g.label)}</span><ChevronDown className={cx("size-3.5 text-muted transition", isOpen && "rotate-180")} /></>}
                </button>
                {!collapsed && isOpen && (
                  <div className="ml-[22px] border-l border-line pl-2">
                    {g.pages.map((p) => {
                      const href = `/${p.slug}`;
                      const active = path === href;
                      return <Link key={p.slug} href={href} className={cx("block rounded-md px-2.5 py-1.5 text-[12.5px] text-muted hover:bg-white/5 hover:text-text", active && "bg-brand/10 !text-brand")}>{l(p.label)}</Link>;
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <button onClick={() => setCollapsed(!collapsed)} className="flex h-11 items-center gap-2.5 border-t border-line px-5 text-[12.5px] text-muted hover:text-text">
          {collapsed ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-4" />{t("collapse")}</>}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-end gap-4 border-b border-line px-6">
          <Clock />
          <Link href="/approvals" className="relative text-muted hover:text-text">
            <Bell className="size-[18px]" />
            {!!approvals.data && <span className="absolute -right-2 -top-1.5 rounded-full bg-bad px-1 text-[9px] font-bold text-white">{approvals.data > 99 ? "99+" : approvals.data}</span>}
          </Link>
          <div className="flex overflow-hidden rounded-md border border-line text-[11px] font-semibold">
            {(["tr", "en"] as const).map((x) => <button key={x} onClick={() => setLocale(x)} className={cx("px-2 py-1", locale === x ? "bg-white/10 text-text" : "text-muted")}>{x.toUpperCase()}</button>)}
          </div>
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-full bg-brand-2/20 text-[11px] font-bold text-brand-2">{initials}</span>
            <div className="leading-tight"><div className="text-[12.5px] font-medium">{me.data?.name}</div><div className="text-[11px] text-muted">{me.data?.email}</div></div>
            <button title={t("logout")} onClick={() => { localStorage.removeItem("gp_token"); router.replace("/login"); }} className="ml-1 text-muted hover:text-bad"><LogOut className="size-4" /></button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto px-6 py-5">{children}</main>
        <footer className="border-t border-line px-6 py-2.5 text-[11px] text-muted">© {new Date().getFullYear()} Genius Pro</footer>
      </div>
    </div>
  );
}

function NavLink({ href, active, icon, label, collapsed }: { href: string; active: boolean; icon: React.ReactNode; label: string; collapsed: boolean }) {
  return (
    <Link href={href} title={label} className={cx("flex items-center gap-2.5 rounded-lg px-3 py-2 text-[12.5px] hover:bg-white/5", active && "bg-brand/10 text-brand")}>
      {icon}{!collapsed && label}
    </Link>
  );
}
