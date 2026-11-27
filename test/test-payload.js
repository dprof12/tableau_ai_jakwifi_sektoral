import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildJakwifiPrompt } from '../api/generate-insight.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadAggregator() {
  const code = fs.readFileSync(path.join(rootDir, 'public/js/jakwifi-aggregator.js'), 'utf8');
  const sandbox = { module: { exports: {} }, exports: {}, globalThis: {} };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  return sandbox.module.exports;
}

const { aggregateJakwifiData } = loadAggregator();

function buildTrendSeries(isEn) {
  const periods = [
    [2021, 1, 2139428, 4818825, 0.8878],
    [2021, 2, 3183708, 7538088, 0.8955],
    [2021, 3, 6146776, 13477014, 0.9282],
    [2022, 1, 8703574, 15210110, 0.9488],
    [2022, 2, 6462380, 18889217, 0.9279],
    [2022, 3, 6759788, 21834852, 0.9341],
    [2023, 1, 3641024, 6448061, 0.9313],
    [2023, 2, 3094288, 5530916, 0.9333],
    [2023, 3, 2843313, 5137123, 0.9378],
    [2024, 1, 5276010, 13353318, 0.9235],
    [2024, 2, 5388785, 15096181, 0.9284],
    [2024, 3, 4888431, 15590312, 0.9352],
    [2025, 1, 4202050, 14219113, 0.9329],
    [2025, 2, 5082488, 18805809, 0.9305],
    [2025, 3, 5058023, 15400318, 0.9272],
    [2026, 1, 6725028, 26423312, 0.9223],
    [2026, 2, 7166546.31, 28522524, 0.9348]
  ];
  return periods.map(([y, cw, bw, aks, up]) => ({
    y,
    cw,
    bw,
    aks,
    up,
    upFmt: isEn ? `${(up * 100).toFixed(2)}%` : `${(up * 100).toFixed(2).replace('.', ',')}%`
  }));
}

function buildKelurahanRows(count) {
  const rows = [];
  for (let i = 1; i <= count; i++) {
    let pts = 10;
    let name = `Kelurahan_${String(i).padStart(3, '0')}`;
    if (i === 1) { name = 'Penjaringan'; pts = 57; }
    else if (i === 2) { name = 'Penggilingan'; pts = 47; }
    else if (i === 3) { name = 'Cengkareng Timur'; pts = 41; }
    else if (i === 4) { name = 'Kapuk'; pts = 38; }
    else if (i === 5) { name = 'Klender'; pts = 35; }
    else if (i === count) { name = 'Pulau Untung Jawa'; pts = 1; }
    rows.push([
      { raw: 2026, formatted: '2026' },
      { raw: 2, formatted: '2' },
      { raw: name, formatted: name },
      { raw: -6.12, formatted: '-6.12' },
      { raw: 106.85, formatted: '106.85' },
      { raw: 'MULTIPOLYGON(((106.8 -6.1, 106.81 -6.11, 106.8 -6.1)))', formatted: 'Polygon' },
      { raw: pts, formatted: String(pts) }
    ]);
  }
  return rows;
}

function runScenario1Id() {
  const series = buildTrendSeries(false);
  const kelRows = buildKelurahanRows(267);
  const duplicatedFilters = [];
  for (let i = 0; i < 9; i++) {
    duplicatedFilters.push({ fieldName: 'Tahun', appliedValues: ['2026'] });
    duplicatedFilters.push({ fieldName: 'Caturwulan', appliedValues: ['2'] });
  }

  const rawSheets = [
    { worksheetName: 'Jumlah Titik', columns: ['Jumlah Titik'], rows: [[{ raw: 2784, formatted: '2.784' }]] },
    {
      worksheetName: 'Kelurahan',
      columns: ['Tahun', 'Caturwulan', 'Kelurahan', 'Latitude (generated)', 'Longitude (generated)', 'Peta Kelurahan', 'Jumlah Titik'],
      rows: kelRows
    },
    {
      worksheetName: 'bw_key',
      columns: ['Jumlah Bandwidth', 'Median Bandwidth'],
      rows: [[{ raw: 7166546.31, formatted: '7.166.546' }, { raw: 491.795, formatted: '491,8' }]]
    },
    {
      worksheetName: 'bw_tren (2)',
      columns: ['Tahun', 'Caturwulan', 'Jumlah Bandwidth'],
      rows: series.map(s => [{ raw: s.y, formatted: String(s.y) }, { raw: s.cw, formatted: String(s.cw) }, { raw: s.bw, formatted: String(s.bw) }])
    },
    {
      worksheetName: 'akses_key',
      columns: ['Jumlah Akses', 'Median Akses'],
      rows: [[{ raw: 28522524, formatted: '28.522.524' }, { raw: 1191, formatted: '1.191' }]]
    },
    {
      worksheetName: 'akses_tren (2)',
      columns: ['Tahun', 'Caturwulan', 'Jumlah Akses'],
      rows: series.map(s => [{ raw: s.y, formatted: String(s.y) }, { raw: s.cw, formatted: String(s.cw) }, { raw: s.aks, formatted: String(s.aks) }])
    },
    {
      worksheetName: 'up_key',
      columns: ['Rata-rata Waktu Aktif'],
      rows: [[{ raw: 0.9348, formatted: '93,48%' }]]
    },
    {
      worksheetName: 'up_tren (2)',
      columns: ['Tahun', 'Caturwulan', 'Rata-rata Waktu Aktif'],
      rows: series.map(s => [{ raw: s.y, formatted: String(s.y) }, { raw: s.cw, formatted: String(s.cw) }, { raw: s.up, formatted: s.upFmt }])
    },
    {
      worksheetName: 'ket_overview',
      columns: ['Tahun', 'Caturwulan'],
      rows: [[{ raw: 2026, formatted: '2026' }, { raw: 2, formatted: '2' }]]
    }
  ];

  const summary = aggregateJakwifiData({
    dashboardName: 'summary (3)',
    language: 'id',
    appliedFilters: duplicatedFilters,
    rawSheets
  });

  const prompt = buildJakwifiPrompt({ jakwifiSummary: summary, language: 'id' });
  console.log('=== SCENARIO 1: summary (3) [ID] ===');
  console.log(`Estimated input tokens: ${prompt.estimatedInputTokens}`);
  console.log(prompt.userPrompt);

  assert.equal(summary.filters.length, 2, 'Filters should be deduplicated to 2');
  assert.equal(summary.activePeriod.label, '2026 CW2');
  assert.equal(summary.mapSummary.totalKelurahan, 267);
  assert.equal(summary.mapSummary.topKelurahan[0].kelurahan, 'Penjaringan');
  assert.equal(summary.kpi.avgUptimePct, 93.48);
  assert.equal(summary.kpi.bwPerAksesGb, 0.25);
  assert.equal(summary.trends.akses.isRecordHigh, true);
  assert.equal(summary.trends.bandwidth.qoq.deltaPct, 6.57);
  assert.equal(summary.trends.uptime.qoq.deltaPp, 1.25);
  assert.ok(!prompt.userPrompt.includes('MULTIPOLYGON'), 'Spatial geometry must be stripped');
  assert.ok(prompt.estimatedInputTokens < 800, `Tokens too high: ${prompt.estimatedInputTokens}`);
}

function runScenario2En() {
  const series = buildTrendSeries(true);
  const kelRows = buildKelurahanRows(267);

  const rawSheets = [
    { worksheetName: 'Jumlah Titik En', columns: ['Jumlah Titik'], rows: [[{ raw: 2784, formatted: '2,784' }]] },
    {
      worksheetName: 'Kelurahan En',
      columns: ['Tahun', 'Caturwulan', 'Kelurahan', 'Latitude (generated)', 'Longitude (generated)', 'Peta Kelurahan', 'Jumlah Titik'],
      rows: kelRows
    },
    {
      worksheetName: 'bw_key En',
      columns: ['Jumlah Bandwidth', 'Median Bandwidth'],
      rows: [[{ raw: 7166546.31, formatted: '7,166,546.31' }, { raw: 491.795, formatted: '491.80' }]]
    },
    {
      worksheetName: 'bw_tren En',
      columns: ['Tahun', 'Caturwulan', 'Jumlah Bandwidth'],
      rows: series.map(s => [{ raw: s.y, formatted: String(s.y) }, { raw: s.cw, formatted: String(s.cw) }, { raw: s.bw, formatted: String(s.bw) }])
    },
    {
      worksheetName: 'akses_key En',
      columns: ['Jumlah Akses', 'Median Akses'],
      rows: [[{ raw: 28522524, formatted: '28,522,524' }, { raw: 1191, formatted: '1,191' }]]
    },
    {
      worksheetName: 'akses_tren En',
      columns: ['Tahun', 'Caturwulan', 'Jumlah Akses'],
      rows: series.map(s => [{ raw: s.y, formatted: String(s.y) }, { raw: s.cw, formatted: String(s.cw) }, { raw: s.aks, formatted: String(s.aks) }])
    },
    {
      worksheetName: 'up_key En',
      columns: ['Rata-rata Waktu Aktif'],
      rows: [[{ raw: 0.9348, formatted: '93.48%' }]]
    },
    {
      worksheetName: 'up_tren En',
      columns: ['Tahun', 'Caturwulan', 'Rata-rata Waktu Aktif'],
      rows: series.map(s => [{ raw: s.y, formatted: String(s.y) }, { raw: s.cw, formatted: String(s.cw) }, { raw: s.up, formatted: s.upFmt }])
    }
  ];

  const summary = aggregateJakwifiData({
    dashboardName: 'summary (3)en',
    language: 'en',
    appliedFilters: [
      { fieldName: 'Tahun', appliedValues: ['2026'] },
      { fieldName: 'Caturwulan', appliedValues: ['2'] }
    ],
    rawSheets
  });

  const prompt = buildJakwifiPrompt({ jakwifiSummary: summary, language: 'en' });
  console.log('\n=== SCENARIO 2: summary (3)en [EN] ===');
  console.log(`Estimated input tokens: ${prompt.estimatedInputTokens}`);

  assert.equal(prompt.lang, 'en');
  assert.equal(summary.mapSummary.totalKelurahan, 267);
  assert.ok(prompt.estimatedInputTokens < 800, `Tokens too high: ${prompt.estimatedInputTokens}`);
}

function runScenario3SingleKelurahan() {
  const rawSheets = [
    { worksheetName: 'Jumlah Titik', columns: ['Jumlah Titik'], rows: [[{ raw: 57, formatted: '57' }]] },
    {
      worksheetName: 'Kelurahan',
      columns: ['Tahun', 'Caturwulan', 'Kelurahan', 'Jumlah Titik'],
      rows: [[{ raw: 2026, formatted: '2026' }, { raw: 2, formatted: '2' }, { raw: 'Penjaringan', formatted: 'Penjaringan' }, { raw: 57, formatted: '57' }]]
    }
  ];

  const summary = aggregateJakwifiData({
    dashboardName: 'summary (3)',
    language: 'id',
    appliedFilters: [
      { fieldName: 'Tahun', appliedValues: ['2026'] },
      { fieldName: 'Caturwulan', appliedValues: ['2'] }
    ],
    selectedMarks: [{ worksheet: 'Kelurahan', mark: 'Kelurahan=Penjaringan' }],
    rawSheets
  });

  console.log('\n=== SCENARIO 3: Interactive Single Kelurahan ===');
  console.log('focusedKelurahan:', summary.mapSummary.focusedKelurahan);
  assert.equal(summary.mapSummary.totalKelurahan, 1);
  assert.equal(summary.mapSummary.focusedKelurahan.kelurahan, 'Penjaringan');
  assert.equal(summary.mapSummary.topKelurahan.length, 0);
  assert.equal(summary.selectedMarks.length, 1);
}

runScenario1Id();
runScenario2En();
runScenario3SingleKelurahan();
console.log('\nALL TESTS PASSED.');
