import "./globals.css";
import type { Metadata } from "next";
import { Providers } from "@/components/providers";

export const metadata: Metadata = { title: "Genius Pro · Yönetim", description: "Ödeme orkestrasyon yönetim paneli" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className="dark">
      <body className="antialiased"><Providers>{children}</Providers></body>
    </html>
  );
}
