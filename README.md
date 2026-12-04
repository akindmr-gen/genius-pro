# Genius Pro

Ödeme orkestrasyon platformu için yönetim paneli: yatırım/çekim işlemleri, üye işyerleri, sağlayıcılar, çift kayıtlı finans defteri, mutabakat, risk/yaptırım kuralları, referans verileri, kullanıcı/yetki/denetim ve entegrasyonlar.

## Mimari

| Katman | Teknoloji |
|---|---|
| Web (`apps/web`) | Next.js 15, React 19, Tailwind 4, TanStack Query, Recharts, TR/EN |
| API (`apps/api`) | NestJS 11, JWT + rol/izin, zod doğrulama, Swagger (`/docs`) |
| Veri (`packages/db`) | PostgreSQL 16, Prisma 6, örnek veri (seed) |
| Altyapı | Redis (kuyruk/zamanlanmış görevler için), Docker Compose |

Temel ilkeler:
- **Çift kayıtlı defter:** her bakiye hareketi borç/alacak postingleriyle tutulur; veritabanı tetikleyicisi dengesiz kaydı commit anında reddeder, postingler değiştirilemez (düzeltme = ters kayıt).
- **Durum makinesi:** işlem durum geçişleri `apps/api/src/modules/transactions/state-machine.ts` içinde tanımlıdır; her geçiş `TransactionEvent` olarak saklanır.
- **Denetim kaydı:** hash zincirli, salt eklenebilir `AuditLog`.
- **Dört göz onayı:** düzeltme, iade ve yüksek tutarlı işlemler `ApprovalScheme` ile onaya düşer; kişi kendi talebini onaylayamaz.
- **Veri kapsamı:** üye işyeri kullanıcıları yalnızca kendi işlemlerini görür.

## Çalıştırma

```bash
cp .env.example .env
docker compose up -d          # PostgreSQL + Redis
pnpm install
pnpm db:migrate               # şema + defter korumaları
pnpm db:seed                  # sahte örnek veri
pnpm --filter @gp/db build
pnpm dev                      # API :4000, Web :3000
```

Örnek kullanıcılar (şifre `Admin123!`): `admin@example.com`, `ops@example.com`, `finance@example.com`, `compliance@example.com`.

Tüm örnek veriler kurgusaldır; IBAN'lar kurgusal banka kodlarıyla üretilir.

## Yol haritası

1. ✅ İskelet, veri modeli, giriş/yetki, menü, ana sayfa, işlemler, onaylar
2. ✅ Üye işyeri/sağlayıcı detayı, çekim takibi ve iadeleri, canlı izleme, yatırım kabulü durdurma, hareket eşleştirme, istisnalar, askıdaki paralar, liste dışa aktarma/sütun seçici
3. ✅ Finans (transfer, düzeltme, hesaplaşma, tahsilat çekimi, komisyon tahsilatı — hepsi onaylı), mutabakat dönemleri, bütünlük kontrolleri, sağlayıcı raporları, CSV dışa aktarım, işlem analizi
4. Risk motoru, yaptırım taraması, webhook/kuyruk işçileri, 2FA, ayar düzenleme
