"use client";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function getToken() {
  return typeof window === "undefined" ? null : localStorage.getItem("gp_token");
}

export async function api<T = any>(path: string, init: RequestInit & { query?: Record<string, any> } = {}): Promise<T> {
  const qs = init.query
    ? "?" + new URLSearchParams(Object.entries(init.query).filter(([, v]) => v !== undefined && v !== "" && v !== null).map(([k, v]) => [k, String(v)])).toString()
    : "";
  const res = await fetch(`/api${path}${qs}`, {
    ...init,
    headers: { "content-type": "application/json", ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}), ...init.headers },
  });
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/login")) {
    localStorage.removeItem("gp_token");
    window.location.href = "/login";
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, typeof body.message === "string" ? body.message : res.statusText);
  }
  return res.json();
}

export const fmtMoney = (v: string | number, cur = "TRY", locale = "tr-TR") =>
  `${Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;
export const fmtDate = (v: string | Date, locale = "tr-TR") =>
  new Date(v).toLocaleString(locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const fmtIban = (v?: string | null) => (v ? v.replace(/(.{4})/g, "$1 ").trim() : "—");
