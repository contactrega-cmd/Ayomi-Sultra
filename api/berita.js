// Vercel Serverless Function: /api/berita
// Menarik RSS resmi Bloomberg Technoz, CNBC Indonesia, dan CNN Indonesia (Ekonomi)
// secara live di server Vercel (tanpa bergantung pada jadwal cron GitHub Actions).

const SOURCES = [
  {
    key: "bloombergtechnoz",
    name: "Bloomberg Technoz",
    url: "https://www.bloombergtechnoz.com",
    rssUrl: "https://www.bloombergtechnoz.com/rss",
  },
  {
    key: "cnbcindonesia",
    name: "CNBC Indonesia",
    url: "https://www.cnbcindonesia.com",
    rssUrl: "https://www.cnbcindonesia.com/rss",
  },
  {
    key: "cnnindonesia",
    name: "CNN Indonesia",
    url: "https://www.cnnindonesia.com",
    rssUrl: "https://www.cnnindonesia.com/ekonomi/rss",
  },
];

const DAYS_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function decodeXmlEntities(str) {
  if (!str) return "";
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = block.match(re);
  return m ? m[1].trim() : "";
}

function extractAttr(block, tagName, attrName) {
  const re = new RegExp(`<${tagName}[^>]*\\s${attrName}=["']([^"']+)["'][^>]*>`, "i");
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]).trim() : "";
}

function cleanSummary(rawDesc) {
  const decoded = decodeXmlEntities(rawDesc || "");
  const plain = decoded.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (plain.length <= 210) return plain;
  return plain.slice(0, 207).replace(/\s+\S*$/, "").replace(/[.,;:]+$/, "") + "...";
}

function extractImgFromDesc(rawDesc) {
  const decoded = decodeXmlEntities(rawDesc || "");
  const m = decoded.match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1].trim() : "";
}

function getOffsetDateParts(dateObj, offsetHours) {
  const shifted = new Date(dateObj.getTime() + offsetHours * 3600 * 1000);
  const year = shifted.getUTCFullYear();
  const monthIdx = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const dow = shifted.getUTCDay();
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  const ss = String(shifted.getUTCSeconds()).padStart(2, "0");
  const mo = String(monthIdx + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  const sign = offsetHours >= 0 ? "+" : "-";
  const absH = String(Math.abs(offsetHours)).padStart(2, "0");
  return {
    year,
    monthIdx,
    day,
    dateStr: `${year}-${mo}-${dd}`,
    dateId: `${DAYS_ID[dow]}, ${day} ${MONTHS_ID[monthIdx]} ${year}`,
    shortDateId: `${day} ${MONTHS_ID[monthIdx]} ${year}`,
    timeStr: `${hh}:${mm}`,
    iso: `${year}-${mo}-${dd}T${hh}:${mm}:${ss}${sign}${absH}:00`,
  };
}

async function fetchSourceFeed(src, todayWibStr) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(src.rssUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; AyomiSultraBot/1.0)",
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const xml = await resp.text();
    const itemMatches = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)];
    const parsed = [];
    const seen = new Set();

    itemMatches.forEach((m, idx) => {
      const block = m[1];
      const title = decodeXmlEntities(extractTag(block, "title")).replace(/\s+/g, " ").trim();
      const link = decodeXmlEntities(extractTag(block, "link")).trim();
      if (!title || !link || seen.has(link)) return;
      seen.add(link);

      const pubRaw = decodeXmlEntities(extractTag(block, "pubDate")).trim();
      const dt = pubRaw ? new Date(pubRaw) : null;
      const validDt = dt && !Number.isNaN(dt.getTime()) ? dt : null;
      const wib = validDt ? getOffsetDateParts(validDt, 7) : null;
      const wita = validDt ? getOffsetDateParts(validDt, 8) : null;

      const rawDesc = extractTag(block, "description");
      const summary = cleanSummary(rawDesc);
      const imageUrl =
        extractAttr(block, "enclosure", "url") ||
        extractAttr(block, "media:content", "url") ||
        extractImgFromDesc(rawDesc);

      parsed.push({
        id: `${src.key}-${idx + 1}`,
        title,
        link,
        pub_date_iso: wib ? wib.iso : "",
        date_wib: wib ? wib.dateStr : "",
        date_id: wib ? wib.dateId : "",
        time_wib: wib ? `${wib.timeStr} WIB` : "",
        time_wita: wita ? `${wita.timeStr} WITA` : "",
        summary,
        image_url: imageUrl,
        source: src.name,
        source_key: src.key,
        source_url: src.url,
      });
    });

    parsed.sort((a, b) => (b.pub_date_iso || "").localeCompare(a.pub_date_iso || ""));
    const todayOnly = parsed.filter((a) => a.date_wib === todayWibStr);
    return { todayOnly, allList: parsed };
  } finally {
    clearTimeout(timer);
  }
}

async function buildLiveNewsPayload() {
  const now = new Date();
  const nowWib = getOffsetDateParts(now, 7);
  const nowWita = getOffsetDateParts(now, 8);
  const todayWibStr = nowWib.dateStr;

  let displayDateStr = todayWibStr;
  let displayDateId = nowWib.dateId;

  const settled = await Promise.allSettled(
    SOURCES.map((src) => fetchSourceFeed(src, todayWibStr))
  );

  let todayCombined = [];
  const fallbackPool = [];
  const sourceCounts = {};
  const sourceStatus = {};

  SOURCES.forEach((src, i) => {
    const res = settled[i];
    if (res.status === "fulfilled") {
      todayCombined.push(...res.value.todayOnly);
      fallbackPool.push(...res.value.allList.slice(0, 20));
      sourceCounts[src.key] = res.value.todayOnly.length;
      sourceStatus[src.key] = "ok";
    } else {
      sourceCounts[src.key] = 0;
      sourceStatus[src.key] = `error: ${res.reason ? res.reason.message : "unknown"}`;
    }
  });

  todayCombined.sort((a, b) => (b.pub_date_iso || "").localeCompare(a.pub_date_iso || ""));

  if (todayCombined.length === 0 && fallbackPool.length > 0) {
    fallbackPool.sort((a, b) => (b.pub_date_iso || "").localeCompare(a.pub_date_iso || ""));
    const latestDate = fallbackPool[0].date_wib || todayWibStr;
    todayCombined = fallbackPool.filter((a) => a.date_wib === latestDate);
    displayDateStr = latestDate;
    displayDateId = fallbackPool[0].date_id || displayDateId;
    SOURCES.forEach((src) => {
      sourceCounts[src.key] = todayCombined.filter((a) => a.source_key === src.key).length;
    });
  }

  return {
    metadata: {
      sumber: "Bloomberg Technoz, CNBC Indonesia, & CNN Indonesia",
      daftar_sumber: SOURCES.map((src) => ({
        key: src.key,
        name: src.name,
        url: src.url,
        count: sourceCounts[src.key] || 0,
        status: sourceStatus[src.key] || "ok",
      })),
      tanggal_berita: displayDateStr,
      tanggal_berita_id: displayDateId,
      waktu_ekstraksi: nowWita.iso,
      waktu_pembaruan_id: `${nowWita.shortDateId}, ${nowWita.timeStr} WITA`,
      total_berita_hari_ini: todayCombined.length,
    },
    articles: todayCombined,
  };
}

module.exports = async function handler(req, res) {
  try {
    const payload = await buildLiveNewsPayload();
    const force = req && req.query && (req.query.force === "1" || req.query.force === "true");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Cache-Control",
      force ? "no-store" : "public, s-maxage=300, stale-while-revalidate=600"
    );
    res.status(200).json(payload);
  } catch (err) {
    res.status(502).json({
      error: "Gagal menarik feed berita live",
      detail: err ? err.message : String(err),
    });
  }
};

module.exports.buildLiveNewsPayload = buildLiveNewsPayload;
