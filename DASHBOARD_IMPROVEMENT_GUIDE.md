# Panduan Upgrade Visual & Interaktivitas Dashboard `bds dashboard jakwifi` (`summary (3)` & `summary (3)en`)

Panduan ini merangkum langkah-langkah implementasi **6 peningkatan visual dan interaktivitas** pada Workbook 40 (`bds dashboard jakwifi`) di Tableau Desktop / Web Edit agar selaras dengan ekstensi AI baru (`tableau-ai-jakwifi-sektoral`).

---

## 1. Perbaikan Label KPI vs Rumus & Deskripsi Header

- **Deskripsi Atas:** Ubah frasa *"secara real-time"* menjadi *"secara berkala per caturwulan"* (untuk `summary (3)`) atau *"periodically per four-month period (caturwulan)"* (untuk `summary (3)en`).
- **Kartu Bandwidth (`bw_key` / `bw_key En`):** Ubah subtitle *"Rataan Serapan Bandwidth Pertitik"* menjadi **"Median Serapan Bandwidth per Titik"** (karena field yang dipakai adalah `MEDIAN([MD_BW])`).
- **Kartu Akses (`akses_key` / `akses_key En`):** Ubah subtitle *"Rataan Pengakses per Titik"* menjadi **"Median Pengakses per Titik"** (karena field yang dipakai adalah `MEDIAN([MD_AKS])`).

---

## 2. Tambahkan Badge Delta Pertumbuhan (`▲ / ▼ %`) di 3 Kartu KPI

> **Penting:** Agar Table Calculation (`LOOKUP(..., -1)`) tidak menjadi kosong saat filter `Tahun` & `Caturwulan` aktif, pastikan filter pada `bw_key`, `akses_key`, dan `up_key` menggunakan **Table Calculation Filter** (`Filter Tahun` = `LOOKUP(ATTR([TAHUN]), 0)` dan `Filter Caturwulan` = `LOOKUP(ATTR([CATURWULAN]), 0)` — kedua field ini sudah tersedia di data source `CATURWULAN JAKWIFI`), bukan dimension filter biasa.

1. Di sheet `bw_key`, `akses_key`, dan `up_key`, letakkan `[TAHUN]` dan `[CATURWULAN]` di **Detail** (urutkan kronologis), lalu tambahkan filter **`LAST() = 0`** (field `Filter Periode Terakhir` sudah ada) agar hanya 1 periode aktif yang tampil.
2. Buat Calculated Field untuk masing-masing KPI:
   - **BW Delta Label:**
     ```tableau
     IF [BW Selisih Persen] >= 0 THEN "▲ +" ELSE "▼ " END
     + STR(ROUND([BW Selisih Persen] * 100, 1)) + "% vs CW sebelumnya"
     ```
   - **Akses Delta Label:**
     ```tableau
     IF [Akses Selisih Persen] >= 0 THEN "▲ +" ELSE "▼ " END
     + STR(ROUND([Akses Selisih Persen] * 100, 1)) + "% vs CW sebelumnya"
     ```
   - **Uptime Delta (poin persentase):**
     ```tableau
     (AVG([AVG_UP]) - LOOKUP(AVG([AVG_UP]), -1)) * 100
     ```
     Lalu format teksnya: `▲ +0,25 pp` / `▼ -0,25 pp vs CW sebelumnya`.
3. Tarik field delta tersebut ke **Text** di bawah angka median, beri ukuran font `9–10pt` (hijau `#16a34a` saat naik, merah `#dc2626` saat turun, atau abu-abu netral).

---

## 3. Ubah Bar Chart `Waktu Aktif` (`up_tren (2)` / `up_tren En`) Jadi Line/Area Chart (Sumbu Y Ter-zoom)

1. Buka sheet `up_tren (2)` (dan `up_tren En`).
2. Di **Marks Card**, ubah tipe grafik dari **Bar** menjadi **Line** (atau **Area** dengan opacity 20–30% + aktifkan **Show Mark Labels** hanya untuk `Min/Max` atau `Most Recent` agar tidak penuh).
3. Klik kanan sumbu Y (`Rata-rata Waktu Aktif`) ➔ **Edit Axis...**:
   - **Hapus centang** pada **Include zero**.
   - Pilih **Automatic** (atau Fixed `0.85` hingga `1.00`) agar fluktuasi 88%–99% terlihat tajam.
4. Klik kanan sumbu Y ➔ **Add Reference Line**:
   - Tambahkan garis target **Constant** (misal `0.95` / `95%`) dengan garis putus-putus abu-abu tipis berlabel `Target 95%`.

---

## 4. Highlight Periode Aktif pada 3 Grafik Tren (`bw_tren`, `akses_tren`, `up_tren`)

Agar batang/titik periode yang sedang dipilih (`Tahun Selected` & `Caturwulan Selected` atau filter aktif) langsung menonjol dibanding 16 periode lainnya:

1. Buat Calculated Field **`Is Active Period`**:
   ```tableau
   STR([TAHUN]) = [Tahun Selected] AND STR([CATURWULAN]) = [Caturwulan Selected]
   ```
   *(Atau sesuaikan dengan tipe data parameter/filter aktif di workbook).*
2. Tarik `Is Active Period` ke **Color** pada `bw_tren (2)`, `akses_tren (2)`, dan `up_tren (2)` (serta versi `En`-nya):
   - **`True`**: Warna aksen penuh (Biru tua untuk Bandwidth, Oranye tua untuk Akses, Hijau tua untuk Uptime).
   - **`False`**: Warna pudar / abu-abu terang (`#CBD5E1` atau warna tema dengan opacity rendah).

---

## 5. Tambahkan Legenda Skala Warna pada Peta `Kelurahan`

1. Buka dashboard `summary (3)` (dan `summary (3)en`).
2. Klik worksheet peta `Kelurahan` ➔ klik panah kecil (`More Options`) ➔ **Legends** ➔ **Color Legend**.
3. Ubah menjadi **Floating**, atur layout **Horizontal** / **Compact** tanpa judul panjang, lalu letakkan rapi di pojok kiri bawah atau kanan bawah area peta `Kelurahan` dengan latar semi-transparan putih.

---

## 6. Aktifkan Interaktivitas Lintas Chart ("Use as Filter")

Agar semua chart bisa menjadi filter interaktif tanpa saling merusak tampilan tren:

1. **Peta `Kelurahan` sebagai Filter:**
   - Klik peta `Kelurahan` ➔ aktifkan ikon **Use as Filter** (ikon corong).
   - Mengklik 1 atau beberapa kelurahan akan langsung memfilter `Jumlah Titik`, `bw_key`, `bw_tren`, `akses_key`, `akses_tren`, `up_key`, `up_tren`, serta **memicu pembaruan narasi AI secara otomatis** (ekstensi sudah mendengarkan `FilterChanged` dan `MarkSelectionChanged`).
2. **Grafik Tren (`bw_tren`, `akses_tren`, `up_tren`) sebagai Filter Periode:**
   - Jangan langsung memakai tombol `Use as Filter` default karena akan menyusutkan grafik tren itu sendiri menjadi 1 batang saja.
   - Gunakan **Dashboard ➔ Actions... ➔ Add Action ➔ Filter...**:
     - **Source Sheets:** `bw_tren (2)`, `akses_tren (2)`, `up_tren (2)` (Run action on: **Select**).
     - **Target Sheets:** `Jumlah Titik`, `Kelurahan`, `bw_key`, `akses_key`, `up_key`, `ket_overview` *(kecualikan 3 sheet tren agar seri historis tetap utuh)*.
     - **Clearing the selection will:** `Show all values` (atau `Leave the filter`).
   - Lakukan hal yang sama untuk tab `summary (3)en` dengan sheet `En`-nya.
3. **Kartu KPI (`Jumlah Titik`, `bw_key`, `akses_key`, `up_key`)** (opsional):
   - Jika diklik, dapat diarahkan ke sheet target atau digunakan untuk reset seleksi.
