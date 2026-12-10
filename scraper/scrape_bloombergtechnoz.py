"""
Aggregator RSS Resmi Kanal Berita AYOMI SULTRA
Menarik berita terbaru yang terbit pada hari ini (zona waktu WIB / UTC+7) dari:
  1. Bloomberg Technoz (https://www.bloombergtechnoz.com/rss)
  2. CNBC Indonesia    (https://www.cnbcindonesia.com/rss)
  3. CNN Indonesia     (https://www.cnnindonesia.com/ekonomi/rss)

Menyimpan hasil gabungan terurut kronologis terbaru-ke-terlama ke:
  data/berita_bloombergtechnoz.json
agar langsung terbaca oleh dashboard dan terotomatisasi tiap jam oleh GitHub Actions.
"""

import os
import re
import sys
import html
import json
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
os.makedirs(DATA_DIR, exist_ok=True)
OUT_FILE = os.path.join(DATA_DIR, "berita_bloombergtechnoz.json")

WIB_TZ = timezone(timedelta(hours=7))
WITA_TZ = timezone(timedelta(hours=8))

DAYS_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
MONTHS_ID = [
    "", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
]

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
}

SOURCES = [
    {
        "key": "bloombergtechnoz",
        "name": "Bloomberg Technoz",
        "url": "https://www.bloombergtechnoz.com",
        "rss_url": "https://www.bloombergtechnoz.com/rss",
    },
    {
        "key": "cnbcindonesia",
        "name": "CNBC Indonesia",
        "url": "https://www.cnbcindonesia.com",
        "rss_url": "https://www.cnbcindonesia.com/rss",
    },
    {
        "key": "cnnindonesia",
        "name": "CNN Indonesia",
        "url": "https://www.cnnindonesia.com",
        "rss_url": "https://www.cnnindonesia.com/ekonomi/rss",
    },
]


def clean_html_text(raw: str) -> str:
    if not raw:
        return ""
    no_tags = re.sub(r"<[^>]+>", " ", raw)
    unescaped = html.unescape(no_tags)
    return re.sub(r"\s+", " ", unescaped).strip()


def extract_img_from_desc(raw: str) -> str:
    if not raw:
        return ""
    m = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', raw, flags=re.IGNORECASE)
    return m.group(1).strip() if m else ""


def format_date_id(dt: datetime, include_day: bool = True) -> str:
    day_name = DAYS_ID[dt.weekday()]
    month_name = MONTHS_ID[dt.month]
    if include_day:
        return f"{day_name}, {dt.day} {month_name} {dt.year}"
    return f"{dt.day} {month_name} {dt.year}"


def fetch_source_articles(src: dict, today_wib_str: str):
    req = urllib.request.Request(src["rss_url"], headers=HEADERS)
    with urllib.request.urlopen(req, timeout=20) as resp:
        xml_text = resp.read().decode("utf-8", errors="ignore")

    root = ET.fromstring(xml_text)
    items = root.findall("./channel/item")
    parsed = []
    seen_links = set()

    for idx, it in enumerate(items):
        raw_title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        if not raw_title or not link or link in seen_links:
            continue

        title = html.unescape(raw_title)
        seen_links.add(link)

        pub_raw = (it.findtext("pubDate") or "").strip()
        dt_wib = None
        if pub_raw:
            try:
                dt_parsed = parsedate_to_datetime(pub_raw)
                if dt_parsed.tzinfo is None:
                    dt_parsed = dt_parsed.replace(tzinfo=WIB_TZ)
                dt_wib = dt_parsed.astimezone(WIB_TZ)
            except Exception:
                dt_wib = None

        date_iso = dt_wib.strftime("%Y-%m-%d") if dt_wib else ""
        dt_wita = dt_wib.astimezone(WITA_TZ) if dt_wib else None

        raw_desc = it.findtext("description") or ""
        summary = clean_html_text(raw_desc)
        if len(summary) > 210:
            summary = summary[:207].rsplit(" ", 1)[0].rstrip(".,;:") + "..."

        enclosure = it.find("enclosure")
        image_url = ""
        if enclosure is not None and enclosure.attrib.get("url"):
            image_url = enclosure.attrib.get("url", "").strip()
        if not image_url:
            for child in it:
                if child.tag.endswith("content") and child.attrib.get("url"):
                    image_url = child.attrib.get("url", "").strip()
                    break
        if not image_url:
            image_url = extract_img_from_desc(raw_desc)

        parsed.append({
            "id": f"{src['key']}-{idx + 1}",
            "title": title,
            "link": link,
            "pub_date_iso": dt_wib.isoformat() if dt_wib else "",
            "date_wib": date_iso,
            "date_id": format_date_id(dt_wib, include_day=True) if dt_wib else "",
            "time_wib": dt_wib.strftime("%H:%M WIB") if dt_wib else "",
            "time_wita": dt_wita.strftime("%H:%M WITA") if dt_wita else "",
            "summary": summary,
            "image_url": image_url,
            "source": src["name"],
            "source_key": src["key"],
            "source_url": src["url"],
        })

    parsed.sort(key=lambda x: x.get("pub_date_iso") or "", reverse=True)
    today_only = [a for a in parsed if a.get("date_wib") == today_wib_str]
    return today_only, parsed


def scrape_all_news(skip_if_unchanged: bool = False):
    now_wib = datetime.now(WIB_TZ)
    now_wita = datetime.now(WITA_TZ)
    today_wib_str = now_wib.strftime("%Y-%m-%d")
    display_date_str = today_wib_str
    display_date_id = format_date_id(now_wib, include_day=True)

    today_combined = []
    all_fallback_pool = []
    source_counts = {}
    source_status = {}

    for src in SOURCES:
        try:
            today_list, all_list = fetch_source_articles(src, today_wib_str)
            today_combined.extend(today_list)
            all_fallback_pool.extend(all_list[:20])
            source_counts[src["key"]] = len(today_list)
            source_status[src["key"]] = "ok"
            print(f"  [OK] {src['name']:18s}: {len(today_list):2d} berita hari ini (total feed: {len(all_list)})")
        except Exception as err:
            source_counts[src["key"]] = 0
            source_status[src["key"]] = f"error: {err}"
            print(f"  [WARN] Gagal menarik {src['name']}: {err}")

    today_combined.sort(key=lambda x: x.get("pub_date_iso") or "", reverse=True)

    if not today_combined and all_fallback_pool:
        all_fallback_pool.sort(key=lambda x: x.get("pub_date_iso") or "", reverse=True)
        latest_date = all_fallback_pool[0].get("date_wib") or today_wib_str
        today_combined = [a for a in all_fallback_pool if a.get("date_wib") == latest_date]
        display_date_str = latest_date
        display_date_id = all_fallback_pool[0].get("date_id") or display_date_id
        for src in SOURCES:
            source_counts[src["key"]] = sum(1 for a in today_combined if a.get("source_key") == src["key"])

    if not today_combined and all(str(v).startswith("error:") for v in source_status.values()):
        print("[ERROR] Seluruh sumber berita gagal dijangkau; berkas lama dipertahankan.")
        sys.exit(1)

    payload = {
        "metadata": {
            "sumber": "Bloomberg Technoz, CNBC Indonesia, & CNN Indonesia",
            "daftar_sumber": [
                {
                    "key": src["key"],
                    "name": src["name"],
                    "url": src["url"],
                    "count": source_counts.get(src["key"], 0),
                    "status": source_status.get(src["key"], "ok"),
                }
                for src in SOURCES
            ],
            "tanggal_berita": display_date_str,
            "tanggal_berita_id": display_date_id,
            "waktu_ekstraksi": now_wita.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
            "waktu_pembaruan_id": f"{now_wita.day} {MONTHS_ID[now_wita.month]} {now_wita.year}, {now_wita.strftime('%H:%M')} WITA",
            "total_berita_hari_ini": len(today_combined),
        },
        "articles": today_combined,
    }

    if skip_if_unchanged and os.path.exists(OUT_FILE):
        try:
            with open(OUT_FILE, "r", encoding="utf-8") as f:
                existing = json.load(f)
            old_sig = [
                (a.get("source_key"), a.get("link"), a.get("title"), a.get("pub_date_iso"))
                for a in existing.get("articles", [])
            ]
            new_sig = [
                (a.get("source_key"), a.get("link"), a.get("title"), a.get("pub_date_iso"))
                for a in today_combined
            ]
            old_date = existing.get("metadata", {}).get("tanggal_berita")
            if old_date == display_date_str and old_sig == new_sig:
                print(f"[SKIP] Tidak ada berita baru sejak pembaruan terakhir ({len(today_combined)} artikel pada {display_date_id}).")
                return False
        except Exception:
            pass

    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"[SUKSES] Total {len(today_combined)} berita ({display_date_id}) tersimpan ke {OUT_FILE}")
    return True


if __name__ == "__main__":
    skip_unchanged = "--skip-if-unchanged" in sys.argv
    scrape_all_news(skip_if_unchanged=skip_unchanged)
