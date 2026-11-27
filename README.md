# Tableau AI Insight Extension — JakWifi Sektoral (`tableau-ai-jakwifi-sektoral`)

Ekstensi AI Dashboard Tableau teroptimasi token (*Client Pre-Aggregation + Session Cache*) khusus untuk Workbook 40 **`bds dashboard jakwifi`** tab **`summary (3)`** (Bahasa Indonesia) dan **`summary (3)en`** (Bahasa Inggris).

## Fitur Utama
- **Zero Hardcoded Data:** Seluruh metrik, periode aktif, delta QoQ/YoY, rasio GB/akses, rekor historis, dan peringkat kelurahan dihitung secara dinamis dari data worksheet, filter, dan seleksi interaktif Tableau.
- **Client Pre-Aggregation (`public/js/jakwifi-aggregator.js`):**
  - Membaca penuh data peta `Kelurahan` (`maxRows: 500`), membuang kolom spasial/koordinat (`Latitude`, `Longitude`, `MULTIPOLYGON`), dan meringkas menjadi cakupan kelurahan + Top 5 / Bottom 3 (atau fokus kelurahan tunggal saat user klik peta).
  - Membaca penuh seri tren (`bw_tren`, `akses_tren`, `up_tren`) dan menghitung otomatis di browser: perubahan **QoQ (%)**, **YoY (%)**, selisih **Uptime (pp)**, **rasio GB/akses**, dan status **rekor tertinggi/terendah**.
  - Deduplikasi filter aktif antar-worksheet dan mendukung interaksi klik lintas chart (`MarkSelectionChanged` + `FilterChanged`).
- **Auto-Detect Bahasa (`ID` / `EN`) & `sessionStorage` Cache:** Deteksi otomatis tab `summary (3)` vs `summary (3)en`, serta cache lokal di browser (`0` token saat kombinasi filter yang sama dibuka kembali).
- **Zero External CDN:** `tableau.extensions.1.latest.js` dan `marked.min.js` dibundel lokal di `public/js/` agar aman dari firewall/proxy di Tableau Desktop.

## Panduan Upgrade Visual Dashboard
Lihat [`DASHBOARD_IMPROVEMENT_GUIDE.md`](./DASHBOARD_IMPROVEMENT_GUIDE.md) untuk langkah lengkap perbaikan label KPI, badge delta `▲/▼ %`, line chart uptime ter-zoom, highlight periode aktif, legenda peta, dan filter interaktif lintas chart.

## Deployment (Vercel) & Pengujian Lokal
1. Install dependensi dan jalankan uji payload lokal:
   ```bash
   npm install
   npm run test-insight
   ```
2. Deploy ke Vercel dengan Environment Variables:
   - `AI_PROVIDER` (`openrouter` / `gemini` / `openai`)
   - `AI_API_KEY` (atau `OPENROUTER_API_KEY` / `GEMINI_API_KEY` / `OPENAI_API_KEY`)
   - `AI_MODEL` (opsional, misal `google/gemini-2.5-flash`)
3. Pastikan URL `<source-location>` di [`tableau-ai-jakwifi-sektoral.trex`](./tableau-ai-jakwifi-sektoral.trex) sesuai dengan domain produksi Vercel Anda.
