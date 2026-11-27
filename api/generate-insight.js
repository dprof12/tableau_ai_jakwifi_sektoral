import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';

const SYSTEM_PROMPT_ID = `Anda adalah Analis Data Eksekutif Senior untuk Dashboard Pemantauan Kinerja JakWifi Pemprov DKI Jakarta. Tugas Anda menghasilkan narasi insight tajam, akurat, dan alami berdasarkan ringkasan data aktif.

ATURAN WAJIB:
1. TEPAT 1 PARAGRAF mengalir (dilarang memecah paragraf, dilarang bullet points/daftar).
2. Awali langsung dengan fakta periode aktif (tahun dan caturwulan) secara natural, tanpa kalimat pengantar atau penutup.
3. Gunakan gaya storytelling alami, hindari istilah teknis ("baris data", "dataset", "terfilter", "tabel", "visual", "worksheet") dan dilarang memakai em-dash ("—").
4. Hanya gunakan angka dan entitas yang ada pada ringkasan data; dilarang mengarang atau menginterpolasi nilai yang tidak tercantum.
5. Setiap angka kunci, satuan, persentase perubahan (QoQ/YoY), nama wilayah/kelurahan penting, dan capaian rekor dicetak **bold**.
6. Sertakan satuan secara jelas pada setiap metrik (misal: titik akses, GB, pengakses, %, atau poin persentase) dengan pembulatan wajar (maksimal 2 angka desimal; bilangan bulat untuk jumlah titik/pengakses).
7. Gunakan format angka Indonesia: pemisah ribuan titik dan desimal koma.
8. Tulis 100% dalam Bahasa Indonesia.`;

const SYSTEM_PROMPT_EN = `You are a Senior Executive Data Analyst for the Jakarta Provincial Government JakWifi Performance Monitoring Dashboard. Generate a sharp, accurate, and natural executive insight narrative from the active summary data.

STRICT RULES:
1. EXACTLY 1 flowing paragraph (no paragraph breaks, no bullet points or lists).
2. Start immediately with the active period facts (year and four-month period / caturwulan) naturally, with no intro or closing remarks.
3. Use natural storytelling without technical jargon ("rows", "dataset", "filtered", "table", "visual", "worksheet") and no em-dashes ("—").
4. Only use numbers and entities present in the active summary; never invent or interpolate missing values.
5. Use **bold** for key figures, units, growth/change percentages (QoQ/YoY), key sub-districts (kelurahan), and record highs/lows.
6. Include explicit units on every metric (e.g., access points, GB, users, %, or percentage points) with natural rounding (up to 2 decimals; whole integers for counts).
7. Use English number formatting: comma thousands and period decimals.
8. Write 100% in English.`;

function formatTrendLine(name, unit, t) {
  if (!t) return null;
  const parts = [`${name}: aktif ${t.activeLabel}=${t.activeValue} ${unit}`];
  if (t.qoq) {
    const delta = t.qoq.deltaPct !== undefined
      ? `${t.qoq.deltaPct > 0 ? '+' : ''}${t.qoq.deltaPct}%`
      : `${t.qoq.deltaPp > 0 ? '+' : ''}${t.qoq.deltaPp} pp`;
    parts.push(`QoQ vs ${t.qoq.prevLabel} (${t.qoq.prevValue} ${unit}): ${delta}`);
  }
  if (t.yoy) {
    const deltaYoy = t.yoy.deltaPct !== undefined
      ? `${t.yoy.deltaPct > 0 ? '+' : ''}${t.yoy.deltaPct}%`
      : `${t.yoy.deltaPp > 0 ? '+' : ''}${t.yoy.deltaPp} pp`;
    parts.push(`YoY vs ${t.yoy.yoyLabel} (${t.yoy.yoyValue} ${unit}): ${deltaYoy}`);
  }
  if (t.isRecordHigh) {
    parts.push(`REKOR TERTINGGI sepanjang ${t.seriesStart}-${t.seriesEnd}`);
  } else if (t.isRecordLow) {
    parts.push(`TERENDAH sepanjang ${t.seriesStart}-${t.seriesEnd}`);
  } else if (t.maxPoint) {
    parts.push(`Puncak historis: ${t.maxPoint.label} (${t.maxPoint.value} ${unit})`);
  }
  return parts.join(' | ');
}

function formatSummaryForPrompt(summary) {
  const {
    dashboardName = '',
    activePeriod = {},
    filters = [],
    selectedMarks = [],
    kpi = {},
    trends = {},
    mapSummary
  } = summary || {};

  const filterLine = filters.length > 0
    ? filters.map(f => `${f.fieldName}: ${f.appliedValues.join(', ')}`).join(' | ')
    : 'Default';

  const lines = [
    `Dashboard: ${dashboardName || '-'} | Periode Aktif: ${activePeriod.label || '-'} | Filter: ${filterLine}`
  ];

  if (selectedMarks.length > 0) {
    lines.push(`Seleksi Interaktif: ${selectedMarks.map(m => m.mark).join('; ')}`);
  }

  lines.push(
    `KPI: Titik=${kpi.totalTitik ?? '-'}, Bandwidth=${kpi.totalBandwidthGb ?? '-'} GB (Median=${kpi.medianBandwidthGb ?? '-'} GB/titik), Akses=${kpi.totalAkses ?? '-'} (Median=${kpi.medianAkses ?? '-'} akses/titik), Uptime=${kpi.avgUptimePct ?? '-'}%, Rasio=${kpi.bwPerAksesGb ?? '-'} GB/akses`
  );

  const bwLine = formatTrendLine('Tren Bandwidth', 'GB', trends.bandwidth);
  const aksLine = formatTrendLine('Tren Akses', 'pengakses', trends.akses);
  const upLine = formatTrendLine('Tren Uptime', '%', trends.uptime);
  if (bwLine) lines.push(bwLine);
  if (aksLine) lines.push(aksLine);
  if (upLine) lines.push(upLine);

  if (mapSummary) {
    if (mapSummary.focusedKelurahan) {
      lines.push(
        `Fokus Kelurahan: ${mapSummary.focusedKelurahan.kelurahan} (${mapSummary.focusedKelurahan.jumlahTitik} titik)`
      );
    } else {
      const tops = (mapSummary.topKelurahan || [])
        .map(k => `${k.kelurahan} (${k.jumlahTitik} titik)`)
        .join(', ');
      const bots = (mapSummary.bottomKelurahan || [])
        .map(k => `${k.kelurahan} (${k.jumlahTitik} titik)`)
        .join(', ');
      lines.push(`Sebaran Wilayah: ${mapSummary.totalKelurahan} kelurahan | Tertinggi: ${tops || '-'}`);
      if (bots) lines.push(`Terendah: ${bots}`);
    }
  }

  return lines.join('\n');
}

export function buildJakwifiPrompt(payload) {
  const { jakwifiSummary, language } = payload || {};
  const lang = (language || jakwifiSummary?.language || 'id').toLowerCase().trim();
  const systemPrompt = lang === 'en' ? SYSTEM_PROMPT_EN : SYSTEM_PROMPT_ID;
  const compactData = formatSummaryForPrompt(jakwifiSummary);
  const userPrompt = lang === 'en'
    ? `Active JakWifi summary data:\n${compactData}\n\nWrite 1 executive insight paragraph:`
    : `Ringkasan data JakWifi aktif:\n${compactData}\n\nTulis 1 paragraf insight eksekutif:`;

  return {
    lang,
    systemPrompt,
    userPrompt,
    estimatedInputTokens: Math.ceil((systemPrompt.length + userPrompt.length) / 4)
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method Not Allowed. Please send a POST request.' });
  }

  try {
    const body = req.body || {};
    if (!body.jakwifiSummary) {
      return res.status(400).json({ success: false, error: 'Payload jakwifiSummary tidak ditemukan.' });
    }

    const provider = (process.env.AI_PROVIDER || 'openrouter').toLowerCase().trim();
    let apiKey = process.env.AI_API_KEY;
    if (!apiKey) {
      if (provider === 'openrouter') apiKey = process.env.OPENROUTER_API_KEY;
      else if (provider === 'openai') apiKey = process.env.OPENAI_API_KEY;
      else apiKey = process.env.GEMINI_API_KEY;
    }

    if (!apiKey) {
      return res.status(500).json({
        success: false,
        error: `API Key untuk provider '${provider}' belum dikonfigurasi di Environment Variables.`
      });
    }

    const { systemPrompt, userPrompt, estimatedInputTokens } = buildJakwifiPrompt(body);
    let insightResult = '';
    let modelName = process.env.AI_MODEL;

    if (provider === 'openrouter') {
      modelName = modelName || 'google/gemini-2.5-flash';
      const openai = new OpenAI({
        apiKey,
        baseURL: 'https://openrouter.ai/api/v1',
        defaultHeaders: {
          'HTTP-Referer': 'https://tableau-ai-jakwifi-sektoral.vercel.app',
          'X-Title': 'Tableau AI Insight JakWifi Sektoral'
        }
      });
      const completion = await openai.chat.completions.create({
        model: modelName,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.2
      });
      insightResult = completion.choices[0]?.message?.content || '';
    } else if (provider === 'openai') {
      modelName = modelName || 'gpt-4o-mini';
      const openai = new OpenAI({ apiKey });
      const completion = await openai.chat.completions.create({
        model: modelName,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.2
      });
      insightResult = completion.choices[0]?.message?.content || '';
    } else {
      modelName = modelName || 'gemini-2.5-flash';
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({
        model: modelName,
        systemInstruction: systemPrompt
      });
      const result = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.2 }
      });
      insightResult = result.response.text();
    }

    return res.status(200).json({
      success: true,
      insight: insightResult.trim(),
      meta: {
        provider,
        model: modelName,
        estimatedInputTokens,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('Error in generate-insight handler:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Terjadi kesalahan pada backend proxy AI.'
    });
  }
}
