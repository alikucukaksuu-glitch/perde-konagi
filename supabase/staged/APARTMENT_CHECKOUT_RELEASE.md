# Daire paketleri — yayın kontrolü

Bu dal paketleri kendiliğinden satışa açmaz. Bakım modu korunur. Paket sepeti tek paketten oluşur; normal ürünler ve ayrı kuponlar ilk sürümde aynı sepette desteklenmez. Mevcut sepet silinmez.

## Yayın öncesi
1. Güncel main ile çakışmaları kontrol edin; bağımsız kupon düzeltmesini ayrıca değerlendirin.
2. Node testleri ve tarayıcı testleri: mobil/masaüstü, geçersiz ölçü, taslak, aktif/pasif paket, tüm paket silme, 7/9/12/14 ürünlü paket.
3. SQL değişikliğini önce izole test veritabanında uygulayın: supabase/staged/apartment_checkout_order_validation.sql. RPC yalnızca service_role erişimine açık kalmalıdır. Sahte fiyat, eksik paket, değişen fiyat ve kargo tutarı reddedilmelidir.
4. qnbpay-cart-quote fonksiyonunu index.ts ve apartment-quote.mjs ile birlikte test ortamına yayınlayın. İyzico canlı başlatma fonksiyonunun item-details.mjs sürümünü senkronize edin; mevcut fonksiyonun diğer dosyaları ve ayarları korunmalıdır.
5. Sandbox'ta 4 paket için başarılı, red, 3DS iptal, mükerrer bildirim, fiyat değişimi testleri; ödeme onayı olmadan üretime aktarım yapılmadığını kontrol edin.
6. Yönetim oturumunda paket yönetimi ve A5 baskıları kontrol edin. 4 satırlı sayfa düzeninin fiziksel çıktı sınırları cihazda doğrulanmalıdır.
7. Testler başarılı olduktan sonra bakım modu açıkken SQL ve edge fonksiyonlarını yayınlayın, ana dalı yayınlayın, sonra paketleri etkinleştirin. Gerçek ödeme ve bakım modunun kaldırılması bu yayın kontrolünün kapsamı dışında.
