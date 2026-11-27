/**
 * Pure client-side pre-aggregator for Tableau JakWifi Sektoral Dashboard
 * (Workbook 40: summary (3) & summary (3)en).
 *
 * Strips spatial/geometry columns from the Kelurahan map, deduplicates
 * filters across all worksheets, and computes QoQ/YoY deltas, uptime pp
 * changes, bandwidth-per-access ratio, and historical record bounds
 * dynamically in the browser (0 LLM tokens).
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.JakwifiAggregator = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function parseNum(rawValue, formattedValue) {
    if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
      return rawValue;
    }
    if (typeof rawValue === 'string') {
      const trimmed = rawValue.trim();
      if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
        const n = Number(trimmed);
        if (Number.isFinite(n)) return n;
      }
    }
    if (formattedValue === null || formattedValue === undefined) {
      return null;
    }
    let str = String(formattedValue).trim();
    if (!str || str === '-' || str.toLowerCase() === 'null') return null;

    str = str.replace(/[%a-zA-Z\s]+$/g, '').trim();
    if (!str) return null;

    const hasComma = str.includes(',');
    const hasDot = str.includes('.');

    if (hasComma && hasDot) {
      if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
        // Indonesian format: 1.234.567,89
        str = str.replace(/\./g, '').replace(',', '.');
      } else {
        // English format: 1,234,567.89
        str = str.replace(/,/g, '');
      }
    } else if (hasComma) {
      if (/^-?\d{1,3}(,\d{3})+$/.test(str)) {
        str = str.replace(/,/g, '');
      } else {
        str = str.replace(',', '.');
      }
    } else if (hasDot) {
      if (/^-?\d{1,3}(\.\d{3})+$/.test(str)) {
        str = str.replace(/\./g, '');
      }
    }

    const parsed = Number(str);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function parseUptimePct(rawValue, formattedValue) {
    const val = parseNum(rawValue, formattedValue);
    if (val === null) return null;
    const fmt = String(formattedValue || '');
    if (fmt.includes('%') && Math.abs(val) <= 1.05) {
      return round2(val * 100);
    }
    if (val > 0 && val <= 1.05) {
      return round2(val * 100);
    }
    return round2(val);
  }

  function getCellText(cell) {
    if (cell === null || cell === undefined) return '';
    if (typeof cell === 'object') {
      const v = cell.formatted !== undefined && cell.formatted !== null ? cell.formatted : cell.raw;
      return v !== undefined && v !== null ? String(v).trim() : '';
    }
    return String(cell).trim();
  }

  function getCellNum(cell) {
    if (cell === null || cell === undefined) return null;
    if (typeof cell === 'object') {
      return parseNum(cell.raw, cell.formatted);
    }
    return parseNum(cell, cell);
  }

  function getCellUptime(cell) {
    if (cell === null || cell === undefined) return null;
    if (typeof cell === 'object') {
      return parseUptimePct(cell.raw, cell.formatted);
    }
    return parseUptimePct(cell, cell);
  }

  function findColIndex(columns, predicate) {
    const lowerCols = columns.map(c => String(c || '').toLowerCase().trim());
    return lowerCols.findIndex(predicate);
  }

  function isSpatialColumn(colName) {
    return /lat|lon|multipolygon|geometry|peta/i.test(String(colName || ''));
  }

  function deduplicateFilters(appliedFilters) {
    const map = new Map();
    (appliedFilters || []).forEach(f => {
      const field = String(f.fieldName || '').trim();
      if (!field) return;
      const key = field.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { fieldName: field, values: new Set() });
      }
      const entry = map.get(key);
      (f.appliedValues || []).forEach(v => {
        const s = String(v).trim();
        if (s) entry.values.add(s);
      });
    });
    return Array.from(map.values())
      .map(e => ({ fieldName: e.fieldName, appliedValues: Array.from(e.values) }))
      .filter(e => e.appliedValues.length > 0);
  }

  function extractSingleNumericFilter(filters, matcher) {
    const match = filters.find(f => matcher(f.fieldName.toLowerCase()));
    if (!match || match.appliedValues.length !== 1) return null;
    const n = parseNum(match.appliedValues[0], match.appliedValues[0]);
    return n !== null ? Math.trunc(n) : null;
  }

  function parsePeriodRows(sheet, isUptime) {
    const cols = sheet.columns || [];
    const rows = sheet.rows || [];
    if (!cols.length || !rows.length) return [];

    const idxYear = findColIndex(cols, c => c === 'tahun' || c.includes('tahun') || c.includes('year'));
    const idxCw = findColIndex(cols, c => c === 'caturwulan' || c.includes('caturwulan') || c === 'cw' || c.includes('quarter'));

    let idxVal = -1;
    if (isUptime) {
      idxVal = findColIndex(cols, c => c.includes('waktu aktif') || c.includes('uptime') || c.includes('avg_up'));
    } else {
      idxVal = findColIndex(cols, c => c.includes('jumlah') || c.includes('sum_bw') || c.includes('sum_aks') || c.includes('bandwidth') || c.includes('akses') || c.includes('access'));
    }
    if (idxVal === -1) {
      idxVal = findColIndex(cols, (c, i) => i !== idxYear && i !== idxCw && !isSpatialColumn(c));
    }

    if (idxYear === -1 || idxCw === -1 || idxVal === -1) return [];

    const periodMap = new Map();
    rows.forEach(r => {
      const year = parseNum(r[idxYear]?.raw ?? r[idxYear], r[idxYear]?.formatted ?? r[idxYear]);
      const cw = parseNum(r[idxCw]?.raw ?? r[idxCw], r[idxCw]?.formatted ?? r[idxCw]);
      const val = isUptime ? getCellUptime(r[idxVal]) : getCellNum(r[idxVal]);
      if (year === null || cw === null || val === null) return;
      const y = Math.trunc(year);
      const q = Math.trunc(cw);
      const key = `${y}-${q}`;
      if (!periodMap.has(key)) {
        periodMap.set(key, { year: y, cw: q, label: `${y} CW${q}`, value: round2(val) });
      }
    });

    return Array.from(periodMap.values()).sort((a, b) => (a.year - b.year) || (a.cw - b.cw));
  }

  function summarizeKelurahanSheet(sheet) {
    const cols = sheet.columns || [];
    const rows = sheet.rows || [];
    if (!cols.length || !rows.length) return null;

    const idxKel = findColIndex(cols, c => !isSpatialColumn(c) && (c === 'kelurahan' || c.includes('kelurahan') || c.includes('desa')));
    const idxYear = findColIndex(cols, c => c === 'tahun' || c.includes('tahun') || c.includes('year'));
    const idxCw = findColIndex(cols, c => c === 'caturwulan' || c.includes('caturwulan') || c === 'cw');

    let idxVal = findColIndex(cols, c => !isSpatialColumn(c) && (c.includes('jumlah titik') || c.includes('titik') || c.includes('count') || c.includes('point')));
    if (idxVal === -1) {
      idxVal = findColIndex(cols, (c, i) => !isSpatialColumn(c) && i !== idxKel && i !== idxYear && i !== idxCw && !c.includes('penyedia'));
    }

    if (idxKel === -1 || idxVal === -1) return null;

    const kelMap = new Map();
    const periodsSeen = new Map();

    rows.forEach(r => {
      const kel = getCellText(r[idxKel]);
      const val = getCellNum(r[idxVal]);
      if (!kel || kel.toLowerCase() === 'null' || val === null) return;

      kelMap.set(kel, (kelMap.get(kel) || 0) + val);

      if (idxYear !== -1 && idxCw !== -1) {
        const y = getCellNum(r[idxYear]);
        const c = getCellNum(r[idxCw]);
        if (y !== null && c !== null) {
          const pKey = `${Math.trunc(y)}-${Math.trunc(c)}`;
          periodsSeen.set(pKey, { year: Math.trunc(y), cw: Math.trunc(c) });
        }
      }
    });

    const records = Array.from(kelMap.entries())
      .map(([kelurahan, jumlahTitik]) => ({ kelurahan, jumlahTitik: Math.round(jumlahTitik) }))
      .filter(r => r.jumlahTitik > 0);

    const totalKelurahan = records.length;
    const totalTitikMap = records.reduce((sum, r) => sum + r.jumlahTitik, 0);
    const sortedDesc = [...records].sort((a, b) => b.jumlahTitik - a.jumlahTitik || a.kelurahan.localeCompare(b.kelurahan));
    const sortedAsc = [...records].sort((a, b) => a.jumlahTitik - b.jumlahTitik || a.kelurahan.localeCompare(b.kelurahan));

    return {
      totalKelurahan,
      totalTitikMap,
      focusedKelurahan: totalKelurahan === 1 ? sortedDesc[0] : null,
      topKelurahan: totalKelurahan > 1 ? sortedDesc.slice(0, 5) : [],
      bottomKelurahan: totalKelurahan > 5 ? sortedAsc.slice(0, 3) : [],
      periodsSeen: Array.from(periodsSeen.values())
    };
  }

  function computeSeriesStats(series, activePeriod, mode) {
    if (!series || series.length === 0) return null;

    let activeIdx = -1;
    if (activePeriod && activePeriod.year !== null && activePeriod.cw !== null) {
      activeIdx = series.findIndex(p => p.year === activePeriod.year && p.cw === activePeriod.cw);
    }
    if (activeIdx === -1) {
      activeIdx = series.length - 1;
    }

    const current = series[activeIdx];
    const prev = activeIdx > 0 ? series[activeIdx - 1] : null;
    const yoy = series.find(p => p.year === current.year - 1 && p.cw === current.cw) || null;

    let minPoint = series[0];
    let maxPoint = series[0];
    for (let i = 1; i < series.length; i++) {
      if (series[i].value < minPoint.value) minPoint = series[i];
      if (series[i].value > maxPoint.value) maxPoint = series[i];
    }

    const stats = {
      activeLabel: current.label,
      activeValue: current.value,
      periodCount: series.length,
      seriesStart: series[0].label,
      seriesEnd: series[series.length - 1].label,
      minPoint,
      maxPoint,
      isRecordHigh: series.length > 1 && current.value >= maxPoint.value,
      isRecordLow: series.length > 1 && current.value <= minPoint.value,
      qoq: null,
      yoy: null
    };

    if (prev) {
      if (mode === 'pp') {
        stats.qoq = {
          prevLabel: prev.label,
          prevValue: prev.value,
          deltaPp: round2(current.value - prev.value)
        };
      } else if (prev.value !== 0) {
        stats.qoq = {
          prevLabel: prev.label,
          prevValue: prev.value,
          deltaPct: round2(((current.value - prev.value) / prev.value) * 100)
        };
      }
    }

    if (yoy) {
      if (mode === 'pp') {
        stats.yoy = {
          yoyLabel: yoy.label,
          yoyValue: yoy.value,
          deltaPp: round2(current.value - yoy.value)
        };
      } else if (yoy.value !== 0) {
        stats.yoy = {
          yoyLabel: yoy.label,
          yoyValue: yoy.value,
          deltaPct: round2(((current.value - yoy.value) / yoy.value) * 100)
        };
      }
    }

    return stats;
  }

  function aggregateJakwifiData(input) {
    const {
      dashboardName = '',
      language = 'id',
      appliedFilters = [],
      selectedMarks = [],
      rawSheets = []
    } = input || {};

    const filters = deduplicateFilters(appliedFilters);
    const kpi = {
      totalTitik: null,
      totalBandwidthGb: null,
      medianBandwidthGb: null,
      totalAkses: null,
      medianAkses: null,
      avgUptimePct: null,
      bwPerAksesGb: null
    };

    let mapSummary = null;
    let bwSeries = [];
    let aksesSeries = [];
    let upSeries = [];
    const overviewPeriods = [];

    for (const sheet of rawSheets) {
      const wsLower = String(sheet.worksheetName || '').toLowerCase().trim();
      const cols = sheet.columns || [];
      const rows = sheet.rows || [];
      if (!cols.length || !rows.length) continue;

      if (wsLower.startsWith('jumlah titik')) {
        const idx = findColIndex(cols, c => c.includes('jumlah titik') || c.includes('titik') || c.includes('count'));
        const targetIdx = idx !== -1 ? idx : 0;
        const val = getCellNum(rows[0][targetIdx]);
        if (val !== null) kpi.totalTitik = Math.round(val);
      } else if (wsLower.startsWith('kelurahan')) {
        mapSummary = summarizeKelurahanSheet(sheet);
      } else if (wsLower.startsWith('bw_key')) {
        const idxSum = findColIndex(cols, c => c.includes('jumlah bandwidth') || c.includes('sum_bw'));
        const idxMed = findColIndex(cols, c => c.includes('median bandwidth') || c.includes('md_bw'));
        if (idxSum !== -1) kpi.totalBandwidthGb = round2(getCellNum(rows[0][idxSum]) ?? 0);
        if (idxMed !== -1) kpi.medianBandwidthGb = round2(getCellNum(rows[0][idxMed]) ?? 0);
      } else if (wsLower.startsWith('akses_key')) {
        const idxSum = findColIndex(cols, c => c.includes('jumlah akses') || c.includes('sum_aks'));
        const idxMed = findColIndex(cols, c => c.includes('median akses') || c.includes('md_aks'));
        if (idxSum !== -1) kpi.totalAkses = Math.round(getCellNum(rows[0][idxSum]) ?? 0);
        if (idxMed !== -1) kpi.medianAkses = Math.round(getCellNum(rows[0][idxMed]) ?? 0);
      } else if (wsLower.startsWith('up_key')) {
        const idxUp = findColIndex(cols, c => c.includes('waktu aktif') || c.includes('uptime') || c.includes('avg_up'));
        const targetIdx = idxUp !== -1 ? idxUp : 0;
        const val = getCellUptime(rows[0][targetIdx]);
        if (val !== null) kpi.avgUptimePct = val;
      } else if (wsLower.startsWith('bw_tren')) {
        bwSeries = parsePeriodRows(sheet, false);
      } else if (wsLower.startsWith('akses_tren')) {
        aksesSeries = parsePeriodRows(sheet, false);
      } else if (wsLower.startsWith('up_tren')) {
        upSeries = parsePeriodRows(sheet, true);
      } else if (wsLower.startsWith('ket_overview')) {
        const idxY = findColIndex(cols, c => c === 'tahun' || c.includes('tahun') || c.includes('year'));
        const idxC = findColIndex(cols, c => c === 'caturwulan' || c.includes('caturwulan') || c === 'cw');
        if (idxY !== -1 && idxC !== -1) {
          rows.forEach(r => {
            const y = getCellNum(r[idxY]);
            const c = getCellNum(r[idxC]);
            if (y !== null && c !== null) {
              overviewPeriods.push({ year: Math.trunc(y), cw: Math.trunc(c) });
            }
          });
        }
      }
    }

    if (kpi.totalTitik === null && mapSummary && mapSummary.totalTitikMap > 0) {
      kpi.totalTitik = mapSummary.totalTitikMap;
    }

    if (kpi.totalBandwidthGb && kpi.totalAkses && kpi.totalAkses > 0) {
      kpi.bwPerAksesGb = round2(kpi.totalBandwidthGb / kpi.totalAkses);
    }

    // Determine active period dynamically from filters -> map/overview -> latest trend point
    let activeYear = extractSingleNumericFilter(filters, f => f === 'tahun' || f.includes('tahun') || f.includes('year'));
    let activeCw = extractSingleNumericFilter(filters, f => f === 'caturwulan' || f.includes('caturwulan') || f === 'cw');

    if ((activeYear === null || activeCw === null) && overviewPeriods.length === 1) {
      activeYear = activeYear ?? overviewPeriods[0].year;
      activeCw = activeCw ?? overviewPeriods[0].cw;
    }
    if ((activeYear === null || activeCw === null) && mapSummary && mapSummary.periodsSeen.length === 1) {
      activeYear = activeYear ?? mapSummary.periodsSeen[0].year;
      activeCw = activeCw ?? mapSummary.periodsSeen[0].cw;
    }
    const refSeries = bwSeries.length ? bwSeries : (aksesSeries.length ? aksesSeries : upSeries);
    if ((activeYear === null || activeCw === null) && refSeries.length > 0) {
      const latest = refSeries[refSeries.length - 1];
      activeYear = activeYear ?? latest.year;
      activeCw = activeCw ?? latest.cw;
    }

    const activePeriod = {
      year: activeYear,
      cw: activeCw,
      label: activeYear !== null && activeCw !== null ? `${activeYear} CW${activeCw}` : null
    };

    const trends = {
      bandwidth: computeSeriesStats(bwSeries, activePeriod, 'pct'),
      akses: computeSeriesStats(aksesSeries, activePeriod, 'pct'),
      uptime: computeSeriesStats(upSeries, activePeriod, 'pp')
    };

    // Fallback KPI values from active trend point if key sheet was empty
    if (kpi.totalBandwidthGb === null && trends.bandwidth) {
      kpi.totalBandwidthGb = trends.bandwidth.activeValue;
    }
    if (kpi.totalAkses === null && trends.akses) {
      kpi.totalAkses = Math.round(trends.akses.activeValue);
    }
    if (kpi.avgUptimePct === null && trends.uptime) {
      kpi.avgUptimePct = trends.uptime.activeValue;
    }
    if (kpi.bwPerAksesGb === null && kpi.totalBandwidthGb && kpi.totalAkses && kpi.totalAkses > 0) {
      kpi.bwPerAksesGb = round2(kpi.totalBandwidthGb / kpi.totalAkses);
    }

    return {
      dashboardName,
      language,
      activePeriod,
      filters,
      selectedMarks: (selectedMarks || []).slice(0, 5),
      kpi,
      trends,
      mapSummary: mapSummary
        ? {
            totalKelurahan: mapSummary.totalKelurahan,
            focusedKelurahan: mapSummary.focusedKelurahan,
            topKelurahan: mapSummary.topKelurahan,
            bottomKelurahan: mapSummary.bottomKelurahan
          }
        : null
    };
  }

  return {
    aggregateJakwifiData,
    parseNum,
    parseUptimePct
  };
});
