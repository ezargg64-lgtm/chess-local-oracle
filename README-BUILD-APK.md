# Cara pakai workflow Build APK

1. Taruh folder `.github` dari paket ini di root repo proyek Android kamu,
   sejajar dengan `settings.gradle` atau `build.gradle` utama.
   Hasilnya: `.github/workflows/build-apk.yml`
2. Commit dan push ke branch `main` atau `master`.
   Workflow jalan otomatis. Bisa juga dijalankan manual dari tab
   Actions > Build APK > Run workflow.
3. Tunggu job selesai (biasanya 2-5 menit untuk proyek WebView kecil).
4. Buka tab Actions > run yang selesai > bagian Artifacts >
   unduh `app-debug-apk`. Di dalamnya ada file `.apk` debug.
5. Instal APK di HP. Ini APK debug, ditandatangani kunci debug,
   cukup untuk tes sendiri, bukan untuk Play Store.

Catatan:
- Workflow memakai JDK 17 (Temurin) dan Android SDK dari runner.
- Kalau proyekmu punya `gradlew`, workflow memakainya. Kalau tidak ada,
   workflow memakai Gradle bawaan runner, versi bisa beda dari yang
   diharapkan proyek. Lebih aman commit `gradlew` dan folder `gradle/wrapper`.
- Kalau build gagal karena versi compileSdk atau build-tools,
   sesuaikan `compileSdk` di `build.gradle` modul app dengan yang
   tersedia, atau tambahkan langkah sdkmanager di workflow.
- Aset web dibaca dari folder `web/` di root repo oleh task Gradle
   `syncWebAssets` (lihat `app/build.gradle`), jadi cukup satu salinan
   di repo: `web/stockfish-engine.js` harus ada.
- Engine (`web/stockfish-engine.js`, ~4.9 MB) diunggah sekali lewat
   web GitHub kalau tidak bisa ikut ter-push otomatis.
