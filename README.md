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
4. ✅ Risk motoru (kural ifadeleri, metrikler), yaptırım taraması (benzerlik eşiği, inceleme), üye işyeri API v1, yönlendirme kuralları, webhook teslimi + zamanlanmış iş işçisi, 2FA (TOTP), yönetim ekranlarında düzenleme (kullanıcı, API uygulaması, webhook, risk kuralı, yönlendirme, onay şeması)

## Üye işyeri API v1

`Authorization: Bearer gp_<önek>_<gizli>` başlığıyla çağrılır; anahtar yalnızca sha256 özeti olarak saklanır ve oluşturulurken bir kez gösterilir (Entegrasyon → API uygulamaları).

| Uç nokta | Açıklama |
|---|---|
| `POST /api/v1/deposits` | Yatırım talebi; `merchantRef` ile idempotent, risk + yaptırım kontrolü, yönlendirme ile sağlayıcı/hesap seçimi |
| `POST /api/v1/withdrawals` | Çekim talebi; IBAN mod-97 doğrulaması, eşik üstü tutarlar onaya düşer |
| `GET /api/v1/transactions/:merchantRef` | İşlem durumu |
| `GET /api/v1/balance` | Üye işyeri bakiyesi (defterden) |

Durum değişiklikleri webhook olarak gönderilir: `X-GP-Timestamp` ve `X-GP-Signature` (HMAC-SHA256, `ts.body` üzerinden), üstel geri çekilme, en fazla 8 deneme.

## İşçi

`pnpm --filter @gp/api worker` zamanlanmış işleri (süresi dolan işlemler, webhook yeniden deneme, yaptırım listesi yenileme) PostgreSQL advisory lock ile tek kopya çalıştırır; işler Ayarlar → Zamanlanmış işler ekranından açılıp kapatılır.

## Test

```bash
pnpm --filter @gp/api test    # IBAN, benzerlik, durum makinesi, TOTP (RFC 6238), şifreleme, webhook imzası
```

## Docker ile tam kurulum

```bash
docker compose --profile app up -d --build   # postgres, redis, migrate+seed, api, worker, web
```

