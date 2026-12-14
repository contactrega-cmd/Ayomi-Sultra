/**
 * Vercel Serverless Function: Real-Time Harga Emas Indonesia & Dunia (Harga-Emas.org)
 * Endpoint: /api/emas  (CDN cache 15 menit; ?force=1 bypass cache untuk data segar detik itu juga)
 */

const SOURCE_URL = "https://harga-emas.org/";
const MONTHS_ID = [
  "", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

function stripTags(s) {
  return String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function parseIdNumber(raw) {
  if (!raw) return null;
  let s = String(raw).trim().replace(/[^\d,.\-+]/g, "");
  if (!s) return null;
  if (s.includes(",")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (/\.\d{3}($|\.)/.test(s)) {
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function splitValAndDelta(cellText) {
  const m = String(cellText || "").match(/^\s*([^\(]+?)\s*(?:\(\s*([^\)]+?)\s*\))?\s*$/);
  if (!m) return [null, null];
  return [parseIdNumber(m[1]), m[2] ? parseIdNumber(m[2]) : null];
}

function formatIsoWitaId(isoStr) {
  if (!isoStr) return "-";
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return isoStr;
    const wita = new Date(dt.getTime() + 8 * 3600 * 1000);
    const d = wita.getUTCDate();
    const m = MONTHS_ID[wita.getUTCMonth() + 1] || "";
    const y = wita.getUTCFullYear();
    const hh = String(wita.getUTCHours()).padStart(2, "0");
    const mm = String(wita.getUTCMinutes()).padStart(2, "0");
    return `${d} ${m} ${y}, ${hh}:${mm} WITA`;
  } catch (_) {
    return isoStr;
  }
}

function extractBalancedJson(str, startIdx) {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i];
    if (inStr) {
      if (esc) { esc = false; }
      else if (ch === "\\") { esc = true; }
      else if (ch === '"') { inStr = false; }
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return str.slice(startIdx, i + 1);
    }
  }
  return null;
}

async function fetchHargaEmasLive() {
  const res = await fetch(SOURCE_URL, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} dari harga-emas.org`);
  const html = await res.text();

  // 1. Parse __next_f chunks for goldPriceHistoryData
  const chunkRe = /self\.__next_f\.push\(\[1,"(.*?)"\]\)/gs;
  let fullNext = "";
  let m;
  while ((m = chunkRe.exec(html)) !== null) {
    if (!m[1]) continue;
    try {
      fullNext += JSON.parse('"' + m[1] + '"');
    } catch (_) {}
  }

  const marker = '"goldPriceHistoryData":';
  const pos = fullNext.indexOf(marker);
  if (pos === -1) throw new Error("goldPriceHistoryData tidak ditemukan");
  const jsonSlice = extractBalancedJson(fullNext, pos + marker.length);
  if (!jsonSlice) throw new Error("Gagal mengekstrak JSON goldPriceHistoryData");
  const goldHistObj = JSON.parse(jsonSlice);

  const currentRaw = goldHistObj.current || {};
  const historyRaw = Array.isArray(goldHistObj.history) ? goldHistObj.history : [];

  const byDate = new Map();
  for (const item of historyRaw) {
    const upd = String(item.updated_at || "");
    if (upd.length < 10) continue;
    const d = upd.slice(0, 10);
    if (item.sell == null || item.buy == null) continue;
    const prev = byDate.get(d);
    if (!prev || upd.length > prev._rawLen) {
      byDate.set(d, {
        d,
        sell: Math.round(Number(item.sell)),
        buy: Math.round(Number(item.buy)),
        _rawLen: upd.length,
      });
    }
  }
  const historyDaily = [...byDate.values()]
    .sort((a, b) => a.d.localeCompare(b.d))
    .map(({ d, sell, buy }) => ({ d, sell, buy }));

  // 2. Parse HTML tables (Spot Dunia & Pecahan Antam/Pegadaian)
  const tables = html.match(/<table[^>]*>[\s\S]*?<\/table>/gi) || [];
  const spotTable = [];
  if (tables.length >= 1) {
    const trs = tables[0].match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    for (const tr of trs) {
      const cells = (tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map(stripTags);
      if (cells.length >= 3 && cells[0].toLowerCase() !== "satuan") {
        const [usd, usdDelta] = splitValAndDelta(cells[1]);
        const [idr, idrDelta] = splitValAndDelta(cells[2]);
        if (usd != null && idr != null) {
          spotTable.push({
            satuan: cells[0],
            usd: Number(usd.toFixed(2)),
            usd_delta: usdDelta != null ? Number(usdDelta.toFixed(2)) : 0,
            idr: Number(idr.toFixed(2)),
            idr_delta: idrDelta != null ? Number(idrDelta.toFixed(2)) : 0,
          });
        }
      }
    }
  }

  const denominations = [];
  let antamNote = "";
  let pegadaianNote = "";
  let antamBuyback1g = null;
  if (tables.length >= 2) {
    const trs = tables[1].match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    for (const tr of trs) {
      const cells = (tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map(stripTags);
      if (cells.length >= 3) {
        const wRaw = cells[0];
        if (["satuan", "gram"].includes(wRaw.toLowerCase())) continue;
        if (wRaw === "") {
          antamNote = cells[1];
          pegadaianNote = cells[2];
          const mBb = antamNote.match(/Rp\s*([\d.]+)/);
          if (mBb) antamBuyback1g = Number(mBb[1].replace(/\./g, ""));
          continue;
        }
        const wNum = parseIdNumber(wRaw);
        const antamP = parseIdNumber(cells[1]);
        const pegP = parseIdNumber(cells[2]);
        if (wNum != null) {
          denominations.push({
            gram: wNum,
            label: `${wRaw.replace(".", ",")} gr`,
            antam: antamP != null ? Math.round(antamP) : null,
            pegadaian: pegP != null ? Math.round(pegP) : null,
          });
        }
      }
    }
  }
  denominations.sort((a, b) => a.gram - b.gram);

  const antam1g = (denominations.find(d => Math.abs(d.gram - 1) < 1e-6) || {}).antam || null;
  const pegadaian1g = (denominations.find(d => Math.abs(d.gram - 1) < 1e-6) || {}).pegadaian || null;
  const spotGram = spotTable.find(s => s.satuan.toLowerCase().includes("gram")) || {};
  const spotOz = spotTable.find(s => s.satuan.toLowerCase().includes("ounce")) || {};
  const kursImplied = (spotGram.idr && spotGram.usd) ? Math.round(spotGram.idr / spotGram.usd) : null;

  const updatedIso = currentRaw.updated_at || new Date().toISOString();
  const lastHist = historyDaily[historyDaily.length - 1] || {};
  const sellNow = Math.round(Number(currentRaw.sell || lastHist.sell || 0));
  const buyNow = Math.round(Number(currentRaw.buy || lastHist.buy || 0));
  const midNow = Math.round(Number(currentRaw.midPrice || ((sellNow + buyNow) / 2)));
  const pc = currentRaw.priceChanges || {};

  return {
    metadata: {
      sumber: "Harga-Emas.org",
      tautan: SOURCE_URL,
      updated_at: updatedIso,
      updated_at_wita_id: formatIsoWitaId(updatedIso),
      waktu_ekstraksi: new Date().toISOString(),
      periode_mulai: historyDaily.length ? historyDaily[0].d : "-",
      periode_selesai: historyDaily.length ? historyDaily[historyDaily.length - 1].d : "-",
      total_hari: historyDaily.length,
      antam_note: antamNote,
      pegadaian_note: pegadaianNote,
      mode_sumber: "live-serverless",
    },
    current: {
      sell_1g: sellNow,
      buy_1g: buyNow,
      mid_1g: midNow,
      spread_1g: sellNow - buyNow,
      antam_1g: antam1g,
      antam_buyback_1g: antamBuyback1g,
      pegadaian_1g: pegadaian1g,
      spot_idr_gram: spotGram.idr || null,
      spot_idr_gram_delta: spotGram.idr_delta || 0,
      spot_usd_gram: spotGram.usd || null,
      spot_usd_oz: spotOz.usd || null,
      spot_usd_oz_delta: spotOz.usd_delta || 0,
      kurs_usd_idr: kursImplied,
      price_changes: {
        "1d": pc.ONE_DAY ?? null,
        "1w": pc.ONE_WEEK ?? null,
        "1m": pc.ONE_MONTH ?? null,
        "6m": pc.SIX_MONTH ?? null,
        "1y": pc.ONE_YEAR ?? null,
        "3y": pc.THREE_YEAR ?? null,
        "5y": pc.FIVE_YEAR ?? null,
      },
    },
    spot_table: spotTable,
    denominations,
    history: historyDaily,
  };
}

module.exports = async (req, res) => {
  try {
    const force = req.query && (req.query.force === "1" || req.query.force === "true");
    const data = await fetchHargaEmasLive();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Cache-Control",
      force ? "no-store, max-age=0" : "public, s-maxage=900, stale-while-revalidate=1800"
    );
    return res.status(200).json(data);
  } catch (err) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(502).json({ error: String(err && err.message ? err.message : err) });
  }
};
