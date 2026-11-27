/**
 * Tableau AI Insight Extension - JakWifi Sektoral (Token-Optimized)
 * Pre-aggregates all Kelurahan & Trend series in browser before calling API.
 * Zero hardcoded data values.
 */

const state = {
  dashboard: null,
  availableWorksheets: [],
  filterUnregisterHandlers: [],
  debounceTimer: null,
  debounceDelayMs: 500,
  activeAbortController: null,
  isTableauEnvironment: false,
  language: 'id'
};

const elements = {
  loadingView: document.getElementById('loadingView'),
  insightView: document.getElementById('insightView'),
  errorView: document.getElementById('errorView'),
  errorMessage: document.getElementById('errorMessage')
};

document.addEventListener('DOMContentLoaded', () => {
  initTableauExtension();
});

function initTableauExtension() {
  if (typeof tableau !== 'undefined' && tableau.extensions && tableau.extensions.initializeAsync) {
    tableau.extensions.initializeAsync().then(() => {
      state.isTableauEnvironment = true;
      state.dashboard = tableau.extensions.dashboardContent.dashboard;
      state.availableWorksheets = state.dashboard.worksheets || [];

      detectDashboardLanguage();
      attachAllEventListeners();
      triggerDataExtractionAndAnalysis();
    }).catch((err) => {
      console.error('Tableau initializeAsync error:', err);
      setupBrowserPreviewMode();
    });
  } else {
    setupBrowserPreviewMode();
  }
}

function setupBrowserPreviewMode() {
  state.isTableauEnvironment = false;
  detectDashboardLanguage();

  const isEn = state.language === 'en';
  const previewText = isEn
    ? '*Waiting for Tableau JakWifi data... (Open this extension inside the JakWifi Dashboard to see dynamic insights).*'
    : '*Menunggu data Tableau JakWifi... (Buka extension ini di dalam Dashboard JakWifi untuk melihat insight dinamis).*';

  renderInsightMarkdown(previewText);
}

function attachAllEventListeners() {
  state.filterUnregisterHandlers.forEach(unregister => {
    try { unregister(); } catch (e) {}
  });
  state.filterUnregisterHandlers = [];

  state.availableWorksheets.forEach(ws => {
    try {
      state.filterUnregisterHandlers.push(
        ws.addEventListener(tableau.TableauEventType.FilterChanged, onTableauFilterChanged)
      );
      state.filterUnregisterHandlers.push(
        ws.addEventListener(tableau.TableauEventType.MarkSelectionChanged, onTableauFilterChanged)
      );
    } catch (e) {
      console.warn('Failed to attach listener on worksheet:', ws.name, e);
    }
  });

  if (state.dashboard && state.dashboard.getParametersAsync) {
    state.dashboard.getParametersAsync().then(params => {
      params.forEach(param => {
        try {
          state.filterUnregisterHandlers.push(
            param.addEventListener(tableau.TableauEventType.ParameterChanged, onTableauFilterChanged)
          );
        } catch (e) {}
      });
    }).catch(() => {});
  }
}

function onTableauFilterChanged() {
  clearTimeout(state.debounceTimer);
  const isEn = state.language === 'en';
  setLoadingState(true, isEn ? 'Filters updated...' : 'Filter diperbarui...');

  state.debounceTimer = setTimeout(() => {
    triggerDataExtractionAndAnalysis();
  }, state.debounceDelayMs);
}

function getMaxRowsForWorksheet(wsName) {
  const lower = String(wsName || '').toLowerCase().trim();
  if (lower.includes('kelurahan')) return 500;
  if (lower.includes('tren')) return 100;
  return 20;
}

function buildCacheKey(summary) {
  const keyObj = {
    d: summary.dashboardName,
    l: summary.language,
    p: summary.activePeriod?.label,
    f: summary.filters,
    m: summary.selectedMarks,
    t: summary.kpi?.totalTitik,
    b: summary.kpi?.totalBandwidthGb,
    a: summary.kpi?.totalAkses,
    u: summary.kpi?.avgUptimePct
  };
  return `jakwifi_sektoral_ai_v1:${JSON.stringify(keyObj)}`;
}

async function collectSelectedMarks(ws) {
  const marksList = [];
  if (!ws.getSelectedMarksAsync) return marksList;
  try {
    const selection = await ws.getSelectedMarksAsync();
    const tables = selection?.data || [];
    for (const dt of tables) {
      if (!dt.data || dt.data.length === 0) continue;
      const cols = dt.columns.map(c => c.fieldName);
      // Extract only concise non-spatial dimension values from selected marks
      const dimIndices = [];
      dt.columns.forEach((c, idx) => {
        const fn = String(c.fieldName || '');
        if (!/lat|lon|multipolygon|geometry|peta|sum\(|avg\(|med\(|usr:|calculation/i.test(fn)) {
          dimIndices.push(idx);
        }
      });
      if (dimIndices.length > 0 && dt.data.length <= 5) {
        dt.data.forEach(row => {
          const desc = dimIndices
            .map(i => `${cols[i]}=${row[i].formattedValue ?? row[i].value}`)
            .join(', ');
          if (desc) marksList.push({ worksheet: ws.name, mark: desc });
        });
      }
    }
  } catch (e) {}
  return marksList;
}

async function triggerDataExtractionAndAnalysis() {
  if (!state.isTableauEnvironment || !state.dashboard) {
    setupBrowserPreviewMode();
    return;
  }

  if (state.activeAbortController) {
    state.activeAbortController.abort();
  }
  state.activeAbortController = new AbortController();
  const currentSignal = state.activeAbortController.signal;

  detectDashboardLanguage();
  setLoadingState(true);

  try {
    const allAppliedFilters = [];
    const allSelectedMarks = [];

    const sheetResults = await Promise.all(
      state.availableWorksheets.map(async (ws) => {
        try {
          const maxRows = getMaxRowsForWorksheet(ws.name);
          const lowerName = String(ws.name || '').toLowerCase();
          const shouldCheckMarks = lowerName.includes('kelurahan') || lowerName.includes('tren');

          const [summaryData, wsFilters, wsMarks] = await Promise.all([
            ws.getSummaryDataAsync({ maxRows }),
            ws.getFiltersAsync(),
            shouldCheckMarks ? collectSelectedMarks(ws) : Promise.resolve([])
          ]);

          const columns = summaryData.columns.map(c => c.fieldName);
          const rows = summaryData.data.map(r =>
            r.map(cell => ({
              raw: cell.value,
              formatted: cell.formattedValue
            }))
          );

          const filters = [];
          wsFilters.forEach(f => {
            if (f.appliedValues && f.appliedValues.length > 0) {
              filters.push({
                worksheet: ws.name,
                fieldName: f.fieldName,
                appliedValues: f.appliedValues.map(v => v.formattedValue || v.value)
              });
            }
          });

          return {
            sheet: { worksheetName: ws.name, columns, rows },
            filters,
            marks: wsMarks
          };
        } catch (err) {
          console.warn(`Could not read data from worksheet ${ws.name}:`, err);
          return null;
        }
      })
    );

    const rawSheets = [];
    sheetResults.forEach(res => {
      if (!res) return;
      rawSheets.push(res.sheet);
      allAppliedFilters.push(...res.filters);
      allSelectedMarks.push(...res.marks);
    });

    const jakwifiSummary = window.JakwifiAggregator.aggregateJakwifiData({
      dashboardName: state.dashboard.name || 'summary (3)',
      language: state.language,
      appliedFilters: allAppliedFilters,
      selectedMarks: allSelectedMarks,
      rawSheets
    });

    const cacheKey = buildCacheKey(jakwifiSummary);
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        renderInsightMarkdown(cached);
        setLoadingState(false);
        return;
      }
    } catch (e) {}

    const result = await fetchWithRetry('/api/generate-insight', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jakwifiSummary, language: state.language }),
      signal: currentSignal
    }, 2, 1500);

    try {
      sessionStorage.setItem(cacheKey, result.insight);
    } catch (e) {}

    renderInsightMarkdown(result.insight);
    setLoadingState(false);
  } catch (error) {
    if (error.name === 'AbortError') return;
    console.error('Error generating insight:', error);
    const isEn = state.language === 'en';
    let userFriendlyError = error.message;
    if (
      !userFriendlyError ||
      userFriendlyError.includes('Failed to fetch') ||
      userFriendlyError.includes('NetworkError') ||
      userFriendlyError.includes('Transient server error') ||
      userFriendlyError.includes('Load failed')
    ) {
      userFriendlyError = isEn
        ? 'Insight service is busy or connection was interrupted. Please adjust filters again.'
        : 'Layanan insight sedang sibuk atau koneksi tidak stabil. Silakan ubah filter kembali.';
    }
    showError(userFriendlyError);
  }
}

async function fetchWithRetry(url, options, maxRetries = 2, delayMs = 1500) {
  let attempt = 0;
  while (attempt <= maxRetries) {
    try {
      const response = await fetch(url, options);
      if (!response.ok && [502, 503, 504].includes(response.status) && attempt < maxRetries) {
        throw new Error(`Transient server error: ${response.status}`);
      }
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || `Server error: ${response.status}`);
      }
      return result;
    } catch (err) {
      if (err.name === 'AbortError' || (options.signal && options.signal.aborted)) {
        throw err;
      }
      attempt++;
      if (attempt > maxRetries) throw err;

      const isEn = state.language === 'en';
      setLoadingState(
        true,
        isEn ? 'Reconnecting insight service...' : 'Koneksi terputus sesaat, mencoba menghubungkan ulang...'
      );
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
}

function renderInsightMarkdown(markdownText) {
  hideAllViews();
  elements.insightView.classList.remove('hidden');

  let rendered = false;
  if (typeof marked !== 'undefined' && (marked.parse || typeof marked === 'function')) {
    try {
      const parseFn = marked.parse || marked;
      elements.insightView.innerHTML = parseFn(markdownText);
      rendered = true;
    } catch (e) {}
  }

  if (!rendered) {
    elements.insightView.innerHTML = markdownText
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\n\n/g, '<p></p>')
      .replace(/\n/g, '<br>');
  }
}

function setLoadingState(isLoading, customMessage) {
  if (isLoading) {
    hideAllViews();
    elements.loadingView.classList.remove('hidden');
    if (customMessage) {
      const loadingHint = document.getElementById('loadingHint');
      if (loadingHint) loadingHint.textContent = customMessage;
    }
  }
}

function showError(message) {
  hideAllViews();
  elements.errorView.classList.remove('hidden');
  elements.errorMessage.textContent = message;
}

function hideAllViews() {
  elements.loadingView.classList.add('hidden');
  elements.insightView.classList.add('hidden');
  elements.errorView.classList.add('hidden');
}

function detectDashboardLanguage() {
  let lang = 'id';
  const url = window.location.href.toLowerCase();
  const enRegex = /(^|[^a-zA-Z])en($|[^a-zA-Z])/i;

  if (enRegex.test(url)) {
    lang = 'en';
  } else if (state.isTableauEnvironment && state.dashboard && state.dashboard.name) {
    const dbName = state.dashboard.name.trim().toLowerCase();
    if (
      /en$/.test(dbName) ||
      enRegex.test(dbName) ||
      dbName.includes('english')
    ) {
      lang = 'en';
    }
  } else if (!state.isTableauEnvironment && navigator.language && navigator.language.startsWith('en')) {
    lang = 'en';
  }

  state.language = lang;
  applyLanguageToUI();
}

function applyLanguageToUI() {
  const isEn = state.language === 'en';
  const loadingHint = document.getElementById('loadingHint');
  if (loadingHint) {
    loadingHint.textContent = isEn ? 'Generating data insight...' : 'Menyusun insight data...';
  }
  if (elements.insightView) {
    const placeholder = elements.insightView.querySelector('.placeholder-text');
    if (placeholder) {
      placeholder.textContent = isEn ? 'Connecting to Tableau...' : 'Menghubungkan ke Tableau...';
    }
  }
}
