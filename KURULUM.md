# Mesai takip - Kurulum rehberi

Bu rehber teknik bilgi gerektirmez. Toplam süre yaklaşık 30-40 dakika. Her şey ücretsiz planlarla çalışır.

Hazır olması gerekenler: bir e-posta adresi, bu klasördeki dosyalar (`index.html`, `app.js`, `calc.js`, `styles.css`, `config.js`, `sw.js`, `manifest.webmanifest`, iki `icon` dosyası). `schema.sql` ve `calc.test.js` GitHub'a yüklenmek zorunda değil.

## a) Supabase projesi oluştur

1. https://supabase.com adresine git, ücretsiz hesap aç (GitHub veya e-posta ile).
2. **New project** de. Ad: `mesai`. Bir veritabanı şifresi belirle ve güvenli bir yere kaydet (uygulamada kullanılmaz). Bölge: size en yakın (örn. Frankfurt).
3. Proje hazır olana kadar 1-2 dakika bekle.

## b) E-posta onayını KAPAT

Çalışanlar gerçek e-posta kullanmıyor (uygulama kullanıcı adından sahte bir e-posta üretir), bu yüzden onay kapalı olmalı.

1. Sol menü: **Authentication** > **Providers** (veya **Sign In / Providers**) > **Email**.
2. **Confirm email** düğmesini **KAPAT** (OFF). **Save** de.
3. Aynı yerde şifre en az uzunluğu 8 veya daha fazla olsun.

## c) Veritabanını kur (schema.sql)

1. Sol menü: **SQL Editor** > **New query**.
2. `schema.sql` dosyasını Not Defteri ile aç, **tamamını** kopyala, SQL editörüne yapıştır.
3. **Run** de. "Success" yazmalı. Hata çıkarsa ekran görüntüsünü gönder.
4. İsteğe bağlı kontrol: sol menü **Table Editor** > `holidays` tablosunda resmi tatiller (2026-2027) dolu olmalı.

## d) Adres ve anahtarı config.js içine yaz

1. **Project Settings** (dişli simge) > **API** (veya **Data API / API Keys**).
2. **Project URL** değerini kopyala (örn. `https://abcd1234.supabase.co`).
3. **anon public** anahtarını kopyala. **service_role** anahtarını ASLA kullanma, kimseyle paylaşma, GitHub'a koyma.
4. `config.js` dosyasını Not Defteri ile aç. `PASTE_URL` yerine adresi, `PASTE_ANON_KEY` yerine anon anahtarı yapıştır (tırnakları silme). Kaydet.

anon anahtarı herkese açık olacak şekilde tasarlanmıştır; verileri koruyan şey veritabanındaki güvenlik kurallarıdır (schema.sql içinde).

## e) GitHub'a yükle ve yayınla

1. https://github.com adresinde hesap aç. **New repository**: ad `mesai`, **Public** (ücretsiz Pages için gerekli), **Create repository**.
2. **uploading an existing file** (veya **Add file > Upload files**) de. Dosyaları sürükle: `index.html`, `app.js`, `calc.js`, `styles.css`, `config.js`, `sw.js`, `manifest.webmanifest`, `icon-180.png`, `icon-512.png`. **Commit changes** de.
3. **Settings > Pages**: Source = **Deploy from a branch**, Branch = **main**, klasör `/ (root)`, **Save**.
4. 1-2 dakika sonra adres görünür: `https://KULLANICIADIN.github.io/mesai/`. Bu adresi çalışanlara ver. Telefonda "Ana ekrana ekle" ile uygulama gibi kurulur.

Not: depo herkese açık olduğu için içine yalnızca URL ve anon anahtar koyduk; başka bir şey (şifre, service_role) koyma.

## f) 4 kontrol hesabını oluştur

1. Uygulamayı aç, **Kayıt ol** ekranından sırayla şu kullanıcı adlarıyla kayıt ol: `kontrol1`, `kontrol2`, `kontrol3`, `kontrol4` (her biri kendi şifresiyle, ad soyad olarak örn. "Kontrol 1"). Şifreler en az 8 karakter.
2. Supabase > **SQL Editor** > **New query**. Önce kontrol et, dört satır doğru kişilere ait olmalı:
   ```sql
   select id, username, full_name, role from public.profiles order by username;
   ```
3. Doğruysa yükselt:
   ```sql
   update public.profiles set role = 'control' where username in ('kontrol1','kontrol2','kontrol3','kontrol4');
   ```
4. Bu hesaplar çıkış yapıp tekrar girince "kontrol hesabı" görünümünü görür.

Önemli: kontrol hesaplarını diğer çalışanlar kayıt olmadan ÖNCE kendin oluştur. Kullanıcı adı başkası tarafından alınırsa onu yükseltme.

## g) Test listesi

Bir çalışan hesabıyla (Salı günü seç):

| Giriş - Çıkış | Beklenen |
|---|---|
| 07:45 - 17:35 | normal 9:30, mesai 0 |
| 07:44 - 17:30 | normal 9:30, mesai 0:16 |
| 08:00 - 17:36 | normal 9:30, mesai 0:06 |
| 08:00 - 19:00 | normal 9:30, mesai 1:30 |
| 07:30 - 17:30 | normal 9:30, mesai 0:30 |
| Cumartesi 08:00 - 13:00 | normal 0, mesai 5:00 |
| Pazar 09:00 - 14:00 | mesai 5:00, ve %100 mesai 5:00 |
| 29 Ekim 2026 (Per, tatil) "Mesai" tikli 08:00 - 17:30 | normal 0, mesai 9:30 |
| Aynı gün "Normal çalışma" tikli 08:00 - 19:00 | normal 9:30, mesai 1:30 |
| Aynı gün tiksiz | "Tik seç" uyarısı, normal sayılır |
| 20:00 - 02:00 | mesai 6:00 |

Diğer kontroller:

- [ ] Sayfayı yenileyince girilen saatler duruyor (kayıt sunucuda).
- [ ] İki farklı çalışan hesabı açıldığında her biri yalnızca kendi kayıtlarını görüyor.
- [ ] Kontrol hesabı tüm çalışanları tabloda görüyor, birini açıp "Bu ayı onayla" yapabiliyor.
- [ ] Onaylanan ayda çalışan saat değiştiremiyor ("onaylandı, salt okunur" notu görünüyor).
- [ ] "Onayı kaldır" sonrası çalışan yine düzenleyebiliyor.
- [ ] Rapor önizleme A4 sayfayı gösteriyor; "PDF olarak kaydet" yazdırma penceresini açıyor, hedef "PDF olarak kaydet" seçilince Türkçe karakterler doğru.
- [ ] "WhatsApp ile gönder" özet metinle WhatsApp'ı açıyor.
- [ ] Yanlış şifreyle giriş Türkçe hata veriyor; aynı kullanıcı adıyla ikinci kayıt "alınmış" diyor.

## Izin ozelligi: once migration-izin.sql calistirilir

Her gün satırındaki "İzinli" tiki için veritabanına yeni bir sütun eklenir. Sıra önemli: ÖNCE veritabanı, SONRA yeni dosyalar GitHub'a yüklenir. Mevcut kayıtlar silinmez, değişmez.

1. **Yedek al:** Supabase > **Database** > **Backups**, veya **Table Editor** > `entries` > **Export to CSV**.
2. **SQL Editor** > **New query**. `migration-izin.sql` dosyasının tamamını yapıştır, **Run** de. "Success" yazmalı (tekrar çalıştırmak güvenlidir).
3. Sonra GitHub'a şu dosyaları yeniden yükle: `app.js`, `calc.js`, `styles.css`, `sw.js`. Telefonlarda uygulama bir kez kapatılıp açılınca yeni sürüm gelir.
4. Kontrol: bir günde "İzinli" tikle; saatler silinir, normal sütunu "İzinli" yazar, 0 normal / 0 mesai sayılır. Sayfayı yenileyince tik duruyor olmalı.

Migration çalıştırılmadan yeni `app.js` yüklenirse uygulama "Veritabanı henüz güncellenmemiş: migration-izin.sql çalıştırılmalı" mesajını gösterir. Kontrol hesapları da izin sütununu okuduğu için aynı mesajı görür.

## h) Yedek ve güvenlik

- **Yedek:** Supabase > **Table Editor** > ilgili tablo > **Export to CSV** (her ay sonu `entries`, `approvals`, `profiles` için). Ücretli planda otomatik yedek vardır; ücretsizde elle dışa aktar.
- **İki adımlı doğrulama (2FA):** hem GitHub hem Supabase hesabında aç (Account settings > Security).
- Ücretsiz Supabase projesi 1 hafta hiç kullanılmazsa duraklatılabilir; panelden **Restore** ile geri açılır. Bu uygulama her gün kullanıldığı için sorun olmaz.
- Şifre unutan çalışan: uygulamada şifre sıfırlama yoktur (e-postalar gerçek değil). Supabase > **Authentication > Users** içinde kullanıcıyı silip yeniden kayıt ettirmek mümkündür ama o kişinin tüm mesai kayıtları da silinir; önce tabloyu dışa aktar.
- **Sorun giderme (kayıt "kabul edilmedi" derse):** uygulama `kullaniciadi@mesai.example.com` biçiminde sahte e-posta kullanır. Supabase bu alanı reddederse, kendi alan adını kullanan bir adres seç (örn. `mesai-sirketim.com`; gerçek olması gerekmez ama sana ait/uydurma bir alan olsun) ve iki yerde AYNI değeri yaz: `app.js` içinde `EMAIL_DOMAIN` ve `schema.sql` içindeki `handle_new_user` fonksiyonunda `'mesai.example.com'`; sonra schema.sql'i yeniden çalıştır (güvenle tekrar çalışır) ve app.js'i GitHub'a yeniden yükle.
- `config.js` değiştirirsen GitHub'da dosyayı yeniden yükle; tarayıcıda eski sürüm görünürse sayfayı yenile.
