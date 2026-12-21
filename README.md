# Sahil-Deniz Durumu ve Av Kararı — V3.0 WEB Edition

Mehmet Akif AKAY'ın kıyı balıkçılığı uygulamasının web sürümü. Kurulum gerektirmeyen, Türkçe, mobil uyumlu HTML/CSS/JavaScript uygulaması.

## GitHub Pages ile ücretsiz yayın

1. GitHub hesabınızda **sahil-deniz** adında yeni **Public** repository açın.
2. ZIP'i açın. Dosyaları ve assets klasörünü, **index.html doğrudan repository kökünde** olacak şekilde yükleyin. .nojekyll dosyasını da ekleyin (statik dosyalar).
3. Settings > Pages > Build and deployment > Source: Deploy from a branch.
4. Branch: main, folder: /(root), Save.
5. Pages dağıtımı başarılı olduğunda GitHub'ın gösterdiği bağlantıyı açın. Örneğin hesabınız maakay38 ise https://maakay38.github.io/sahil-deniz/

Güncelleme için aynı repository üzerinde değiştirdiğiniz dosyaları commit edin. Bu paket kaynak kodudur; EXE ve Python kurulumu gerektirmez. Test dosyaları yayın için zorunlu değildir.

## Yerel kullanım

ZIP'i açın. Klasörde terminal açıp `python -m http.server 8000` çalıştırın. Tarayıcıda http://localhost:8000 adresini açın. ES modüllerinden dolayı index.html dosyasını çift tıklamak yerine HTTP sunucu kullanın.

## Veri kaynakları

- Hava: Open-Meteo Forecast API (https://open-meteo.com/en/docs)
- Deniz: Open-Meteo Marine API (https://open-meteo.com/en/docs/marine-weather-api)
- Harita: Leaflet 1.9.4, OpenStreetMap katkıcıları (https://www.openstreetmap.org/copyright)
- Resmi deniz uyarıları: https://pirireis.mgm.gov.tr/deniz-uyarilari
- Windy harita bağlantısı: harici görüntüleme; Windy Point Forecast ücretli anahtarı kullanılmaz.

Open-Meteo ücretsiz uç noktaları ticari olmayan kullanım ve kullanım sınırlarına tabidir; halka açık yoğun kullanımda şartları ve kapasiteyi kontrol edin (https://open-meteo.com/en/terms). Harita ve tahmin için internet gerekir. Eksik deniz verisi sıfır dalga olarak değerlendirilmez. Deniz modeli yakın açık deniz hücresini temsil edebilir; Boğaz/kıyı koşulları yerinde farklıdır. Puanlar güvenlik eşiği ve tahmin koşullarına dayalıdır, av başarısı veya güvenliğin garantisi değildir.

## Özellikler ve veri saklama

25 sahil noktası, özel harita koordinatı, saatlik tahminler, av radarı, akıllı av analizi, skor, deniz analizi, favoriler, balık ansiklopedisi, av malzemeleri, av günlüğü ve kontrol listesi. Favori, envanter ve günlük kayıtları tarayıcı localStorage alanında kalır; sunucuya veya GitHub'a gönderilmez. Tarayıcı verileri silinirse kayıtlar silinebilir. Masaüstü V2.2 SQLite/kayıtları otomatik taşınmaz. Günlük ve tahmin CSV dışa aktarımı var. Kullanılan koordinat harita ve tahmin servislerine gönderilir. Mevzuat bilgileri önceki sürümden taşınmıştır ve canlı mevzuat sorgusu değildir.

## Test

`node --test test_model.mjs` ile model birim testlerini çalıştırabilirsiniz.
