# Faz 2 ekran notları

Referans panelin sayfa yapısından çıkarılan ekran ve akış gereksinimleri (yalnızca yapı; veri kopyalanmadı).

## Ortak liste davranışı
- Her listede: Dışa aktar, otomatik yenileme (30 sn), geniş/sıkı satır, sütun seçici, sıralanabilir başlıklar, Önceki/Sonraki sayfalama.

## Üye işyeri / Sağlayıcı detay (aynı iskelet)
- Başlık kartları: Son 7 gün, İşlem sayısı (son 30 gün), Bakiye özeti (ödeme tipi × para birimi: bakiye, çekimde, alacak; sağlayıcıda komisyon, fon)
- Açık talepler (talep, özet, talep eden, tarih), Son değişiklikler (zaman, kaynak, işlem, yapan, hedef)
- Durum ve işlemler: KYC incelemesi, Askıya al, Kapat
- Şirket bilgileri: sistem kodu, ülke, vergi no/dairesi, ticari unvan, görünen ad, adres, yetkili kişi/e-posta/telefon (Düzenle)
- Risk ve yaptırım taraması (üye işyeri), Logo yükleme, Kayıt bilgileri (oluşturan, güncellendi, sürüm, KYC inceleyen/zamanı), Gruplar (gruptan çıkar)
- Liste filtreleri: arama, durum, KYC, grup. Sütunlar: kod, görünen ad, ticari unvan, vergi no, durum, KYC, grup, güncellendi.

## Çekim takibi
- Arama: işlem no veya üye işyeri ref (son 90 gün). Sütunlar: oluşturulma, çekim, üye işyeri, tip, tutar, sağlayıcı, deneme sayısı, neden, işlemler.

## Çekim iadeleri
- Durumlar (ör. "para bekleniyor"); sütunlar: talep zamanı, çekim, tutar, eşleşen, kalan, durum, eşleşen kayıtlar, talep eden. Kısmi eşleşme takibi.

## Canlı izleme
- Yük seviyesi (ölçüm, son değişim, sinyaller), sayaçlar: süresinin %75'ini geçen yatırımlar, sonucu belirsiz çekimler, risk incelemesindeki yatırım/çekimler, taranmadan kabul edilen açık işlemler, yüklenmemiş zorunlu yaptırım listeleri, elle durdurulan işlem kabulü.
- Bekleyen işler (uyarı/kritik): cihaz çevrimdışı, kapalı organizasyona yatırım, çekim sonucu incelemesi, eşleşmeyen giriş/çıkış.
- Webhook gönderimleri son 24 saat saatlik (teslim edildi / bekliyor / gönderilemedi).

## Yatırım kabulü (kill switch)
- Yeni işlem kabulünü durdur (gerekçeli), yeniden açma talepleri onaya düşer (dört göz), geçmiş, günlere göre durdurma/yeniden açma grafiği, değişiklik geçmişi.

## Hareket eşleştirme önerileri
- Sağlayıcı, önerilme, hareket, ilişki, eşleşeceği hareket; "eşi bulunamayan virmanlar" ve "talepli yatırım eşleştirme önerileri" (olası eşler, önerilen yatırım, karar süresi, durum).

## İstisnalar
- Sorunlu işlemler: oluşturulma, önem, tür, sorun, işlem, tutar, durum, bekleyen çözüm.
- Çözüm aksiyonları: sağlayıcı alacağı olarak kaydet, üye işyerine borç yaz, gerekçeyle kapat.

## Askı iadeleri
- Oluşturulma, iade, hareket, tutar, iadenin gideceği IBAN, durum, onay, işlem.

## Bakiye transferleri / Düzeltmeler
- Transfer: sahip, kaynak, hedef, ücret, durum, talep eden. Düzeltme: talep, taraf, tip, tutar, gerekçe, talep eden (onaylı).
