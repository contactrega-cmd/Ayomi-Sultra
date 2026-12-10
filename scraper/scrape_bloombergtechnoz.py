"""
Scraper RSS Resmi Bloomberg Technoz (https://www.bloombergtechnoz.com/rss)
Menarik seluruh berita yang terbit pada hari ini (zona waktu WIB / UTC+7)
dan menyimpannya ke data/berita_bloombergtechnoz.json untuk ditampilkan pada
sub-menu Kanal Berita (Tab Lainnya) di Dashboard AYOMI SULTRA.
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

RSS_URL = "https://www.bloombergtechnoz.com/rss"
WIB_TZ = timezone(timedelta(hours=7))
WITA_TZ = timezone(timedelta(hours=8))

DAYS_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
MONTHS_ID = [
    "", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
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


def scrape_bloombergtechnoz(skip_if_unchanged: bool = False):
    req = urllib.request.Request(
        RSS_URL,
        headers={
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        xml_text = resp.read().decode("utf-8", errors="ignore")

    root = ET.fromstring(xml_text)
    items = root.findall("./channel/item")

    now_wib = datetime.now(WIB_TZ)
    now_wita = datetime.now(WITA_TZ)
    today_wib_str = now_wib.strftime("%Y-%m-%d")

    parsed_all = []
    seen_links = set()

    for idx, it in enumerate(items):
        title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        if not title or not link or link in seen_links:
            continue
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

        raw_desc = it.findtext("description") or ""
        summary = clean_html_text(raw_desc)
        if len(summary) > 220:
            summary = summary[:217].rsplit(" ", 1)[0].rstrip(".,;:") + "..."

        enclosure = it.find("enclosure")
        image_url = ""
        if enclosure is not None and enclosure.attrib.get("url"):
            image_url = enclosure.attrib.get("url", "").strip()
        if not image_url:
            image_url = extract_img_from_desc(raw_desc)

        dt_wita = dt_wib.astimezone(WITA_TZ) if dt_wib else None
        date_iso = dt_wib.strftime("%Y-%m-%d") if dt_wib else ""

        parsed_all.append({
            "id": f"bt-{idx + 1}",
            "title": html.unescape(title),
            "link": link,
            "pub_date_iso": dt_wib.isoformat() if dt_wib else "",
            "date_wib": date_iso,
            "date_id": format_date_id(dt_wib, include_day=True) if dt_wib else "",
            "time_wib": dt_wib.strftime("%H:%M WIB") if dt_wib else "",
            "time_wita": dt_wita.strftime("%H:%M WITA") if dt_wita else "",
            "summary": summary,
            "image_url": image_url,
            "source": "Bloomberg Technoz",
        })

    # Urutkan terbaru ke terlama berdasarkan timestamp ISO
    parsed_all.sort(key=lambda x: x.get("pub_date_iso") or "", reverse=True)

    # Filter berita yang terbit HARI INI (berdasarkan tanggal WIB)
    today_articles = [a for a in parsed_all if a.get("date_wib") == today_wib_str]
    display_date_str = today_wib_str
    display_date_id = format_date_id(now_wib, include_day=True)

    # Fallback jika dijalankan tepat lewat tengah malam sebelum berita pertama terbit
    if not today_articles and parsed_all:
        latest_avail_date = parsed_all[0].get("date_wib") or today_wib_str
        today_articles = [a for a in parsed_all if a.get("date_wib") == latest_avail_date]
        display_date_str = latest_avail_date
        display_date_id = parsed_all[0].get("date_id") or display_date_id

    payload = {
        "metadata": {
            "sumber": "Bloomberg Technoz",
            "url_sumber": "https://www.bloombergtechnoz.com",
            "rss_url": RSS_URL,
            "tanggal_berita": display_date_str,
            "tanggal_berita_id": display_date_id,
            "waktu_ekstraksi": now_wita.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
            "waktu_pembaruan_id": f"{now_wita.day} {MONTHS_ID[now_wita.month]} {now_wita.year}, {now_wita.strftime('%H:%M')} WITA",
            "total_berita_hari_ini": len(today_articles),
        },
        "articles": today_articles,
    }

    if skip_if_unchanged and os.path.exists(OUT_FILE):
        try:
            with open(OUT_FILE, "r", encoding="utf-8") as f:
                existing = json.load(f)
            old_sig = [
                (a.get("link"), a.get("title"), a.get("pub_date_iso"))
                for a in existing.get("articles", [])
            ]
            new_sig = [
                (a.get("link"), a.get("title"), a.get("pub_date_iso"))
                for a in today_articles
            ]
            old_date = existing.get("metadata", {}).get("tanggal_berita")
            if old_date == display_date_str and old_sig == new_sig:
                print(f"[SKIP] Tidak ada berita baru sejak pembaruan terakhir ({len(today_articles)} artikel pada {display_date_id}).")
                return False
        except Exception:
            pass

    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"[SUKSES] {len(today_articles)} berita Bloomberg Technoz ({display_date_id}) tersimpan ke {OUT_FILE}")
    for i, a in enumerate(today_articles, 1):
        print(f"  {i:2d}. [{a['time_wib']}] {a['title']}")
    return True


if __name__ == "__main__":
    skip_unchanged = "--skip-if-unchanged" in sys.argv
    scrape_bloombergtechnoz(skip_if_unchanged=skip_unchanged)
