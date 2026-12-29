#!/usr/bin/env python3
"""
Scraper Resmi Indikator Moneter Bank Indonesia (2024 - sekarang):
1. BI-Rate: https://www.bi.go.id/id/statistik/indikator/bi-rate.aspx
2. Inflasi Nasional (YoY): https://www.bi.go.id/id/statistik/indikator/data-inflasi.aspx
3. Jakarta Interbank Spot Dollar Rate (JISDOR): https://www.bi.go.id/id/statistik/informasi-kurs/jisdor/default.aspx

Menyimpan hasil terstruktur ke data/bi_moneter_2024_2026.json.
Mendukung mode --incremental agar pembaruan harian cepat dan bebas celah.
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import urllib.error
import urllib.parse
import urllib.request
import http.cookiejar

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = BASE_DIR / "data" / "bi_moneter_2024_2026.json"

WITA = timezone(timedelta(hours=8))
WIB = timezone(timedelta(hours=7))

URL_BI_RATE = "https://www.bi.go.id/id/statistik/indikator/bi-rate.aspx"
URL_INFLASI = "https://www.bi.go.id/id/statistik/indikator/data-inflasi.aspx"
URL_JISDOR = "https://www.bi.go.id/id/statistik/informasi-kurs/jisdor/default.aspx"

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)

BULAN_ID = [
    "",
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
]

BULAN_SHORT_ID = [
    "",
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
]

ENG_MONTH_SHORT = [
    "",
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
]

MONTH_NAME_MAP = {
    "jan": 1, "januari": 1, "january": 1,
    "feb": 2, "februari": 2, "february": 2, "peb": 2, "pebruari": 2,
    "mar": 3, "maret": 3, "march": 3,
    "apr": 4, "april": 4,
    "mei": 5, "may": 5,
    "jun": 6, "juni": 6, "june": 6,
    "jul": 7, "juli": 7, "july": 7,
    "agu": 8, "agt": 8, "agustus": 8, "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "okt": 10, "oktober": 10, "oct": 10, "october": 10,
    "nov": 11, "nop": 11, "november": 11, "nopember": 11,
    "des": 12, "desember": 12, "dec": 12, "december": 12,
}


def build_opener() -> urllib.request.OpenerDirector:
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [
        ("User-Agent", USER_AGENT),
        ("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"),
        ("Accept-Language", "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7"),
    ]
    return opener


def fetch_text(
    opener: urllib.request.OpenerDirector,
    url: str,
    data: Optional[bytes] = None,
    headers: Optional[Dict[str, str]] = None,
    timeout: int = 90,
    retries: int = 2,
) -> str:
    last_err: Optional[Exception] = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, data=data, headers=headers or {})
            with opener.open(req, timeout=timeout) as resp:
                raw = resp.read()
                charset = resp.headers.get_content_charset() or "utf-8"
                return raw.decode(charset, errors="replace")
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"Gagal mengambil {url}: {last_err}")


def format_date_id(iso_date: str) -> str:
    dt = datetime.strptime(iso_date, "%Y-%m-%d")
    return f"{dt.day} {BULAN_ID[dt.month]} {dt.year}"


def format_date_short_id(iso_date: str) -> str:
    dt = datetime.strptime(iso_date, "%Y-%m-%d")
    return f"{dt.day} {BULAN_SHORT_ID[dt.month]} {dt.year}"


def format_month_id(ym: str) -> str:
    y, m = map(int, ym.split("-"))
    return f"{BULAN_ID[m]} {y}"


def format_month_short_id(ym: str) -> str:
    y, m = map(int, ym.split("-"))
    return f"{BULAN_SHORT_ID[m]} {str(y)[2:]}"


def parse_id_number(s: str) -> float:
    cleaned = re.sub(r"[^0-9,.\-]", "", s.strip())
    if "," in cleaned and "." in cleaned:
        cleaned = cleaned.replace(".", "").replace(",", ".")
    elif "," in cleaned:
        cleaned = cleaned.replace(",", ".")
    return round(float(cleaned), 4)


def parse_id_date_str(label: str) -> Optional[str]:
    m = re.match(r"^\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s*$", label.strip())
    if not m:
        return None
    day = int(m.group(1))
    mon_key = m.group(2).lower()
    year = int(m.group(3))
    month = MONTH_NAME_MAP.get(mon_key)
    if not month:
        return None
    return f"{year:04d}-{month:02d}-{day:02d}"


def scrape_bi_rate(min_year: int = 2024) -> Dict[str, Any]:
    t0 = time.time()
    opener = build_opener()
    html = fetch_text(opener, URL_BI_RATE, timeout=90, retries=2)

    m = re.search(
        r'id="[^"]*HiddenFieldChartData[^"]*"[^>]*value="([^"]+)"',
        html,
        re.IGNORECASE,
    )
    if not m:
        m = re.search(
            r'value="([^"]+)"[^>]*id="[^"]*HiddenFieldChartData[^"]*"',
            html,
            re.IGNORECASE,
        )
    if not m:
        raise RuntimeError("HiddenFieldChartData tidak ditemukan di halaman BI-Rate.")

    raw_json = html_lib.unescape(m.group(1))
    arr = json.loads(raw_json)
    if not isinstance(arr, list) or not arr:
        raise RuntimeError("Data chart BI-Rate kosong.")

    parsed_all: List[Tuple[str, float]] = []
    for item in arr:
        if not isinstance(item, list) or len(item) < 2:
            continue
        ts_ms, val = item[0], item[1]
        dt = datetime.fromtimestamp(float(ts_ms) / 1000.0, tz=timezone.utc)
        iso = dt.strftime("%Y-%m-%d")
        parsed_all.append((iso, round(float(val), 2)))

    # Deduplicate & sort ascending
    dedup = {}
    for iso, val in parsed_all:
        dedup[iso] = val
    sorted_all = sorted(dedup.items(), key=lambda x: x[0])

    # Keep rows >= min_year-01-01, while retaining immediate previous row for delta
    min_iso = f"{min_year:04d}-01-01"
    series: List[Dict[str, Any]] = []
    prev_val: Optional[float] = None
    for iso, val in sorted_all:
        if iso < min_iso:
            prev_val = val
            continue
        delta = round(val - prev_val, 2) if prev_val is not None else 0.0
        series.append(
            {
                "date": iso,
                "label": format_date_id(iso),
                "short_label": format_date_short_id(iso),
                "year": int(iso[:4]),
                "rate": val,
                "delta": delta,
            }
        )
        prev_val = val

    if len(series) < 12:
        raise RuntimeError(f"Jumlah data BI-Rate >= {min_year} terlalu sedikit ({len(series)}).")

    latest = series[-1]
    prev = series[-2] if len(series) >= 2 else latest
    elapsed = round(time.time() - t0, 1)
    print(
        f"[BI-Rate] OK: {len(series)} RDG ({series[0]['date']} s.d. {latest['date']}, "
        f"terbaru {latest['rate']:.2f}%) dalam {elapsed}s"
    )
    return {
        "name": "BI-Rate",
        "unit": "%",
        "source_url": URL_BI_RATE,
        "count": len(series),
        "latest": latest,
        "previous": prev,
        "series": series,
    }


def scrape_inflasi_nasional(min_year: int = 2024) -> Dict[str, Any]:
    t0 = time.time()
    opener = build_opener()
    html = fetch_text(opener, URL_INFLASI, timeout=90, retries=2)

    m = re.search(r"window\.renderInflasiChart\(\s*(\[\[.*?\]\])", html, re.S)
    if not m:
        raise RuntimeError("window.renderInflasiChart(...) tidak ditemukan di halaman Inflasi Nasional.")

    arr = json.loads(m.group(1))
    if not isinstance(arr, list) or not arr:
        raise RuntimeError("Data chart Inflasi Nasional kosong.")

    dedup: Dict[str, float] = {}
    for item in arr:
        if not isinstance(item, list) or len(item) < 2:
            continue
        ts_ms, val = item[0], item[1]
        dt = datetime.fromtimestamp(float(ts_ms) / 1000.0, tz=timezone.utc)
        ym = dt.strftime("%Y-%m")
        dedup[ym] = round(float(val), 2)

    sorted_all = sorted(dedup.items(), key=lambda x: x[0])
    min_ym = f"{min_year:04d}-01"
    series: List[Dict[str, Any]] = []
    prev_val: Optional[float] = None
    for ym, val in sorted_all:
        if ym < min_ym:
            prev_val = val
            continue
        delta = round(val - prev_val, 2) if prev_val is not None else 0.0
        series.append(
            {
                "ym": ym,
                "label": format_month_id(ym),
                "short_label": format_month_short_id(ym),
                "year": int(ym[:4]),
                "month": int(ym[5:7]),
                "yoy": val,
                "delta": delta,
            }
        )
        prev_val = val

    if len(series) < 12:
        raise RuntimeError(f"Jumlah data Inflasi Nasional >= {min_year} terlalu sedikit ({len(series)}).")

    latest = series[-1]
    prev = series[-2] if len(series) >= 2 else latest
    elapsed = round(time.time() - t0, 1)
    print(
        f"[Inflasi Nasional] OK: {len(series)} bulan ({series[0]['ym']} s.d. {latest['ym']}, "
        f"terbaru {latest['yoy']:.2f}% YoY) dalam {elapsed}s"
    )
    return {
        "name": "Inflasi Nasional (YoY)",
        "unit": "%",
        "target_low": 1.5,
        "target_high": 3.5,
        "target_label": "2,5 ± 1%",
        "source_url": URL_INFLASI,
        "count": len(series),
        "latest": latest,
        "previous": prev,
        "series": series,
    }


def _extract_jisdor_arrays(html: str) -> List[Tuple[str, float]]:
    m_kurs = re.search(r"const\s+kursFormatted\s*=\s*(\[[^\]]*\])", html, re.S)
    m_cats = re.search(r"categories\s*:\s*(\[[^\]]*\])", html, re.S)
    if not m_kurs or not m_cats:
        raise RuntimeError("Array kursFormatted/categories tidak ditemukan pada halaman JISDOR.")

    kurs_list = json.loads(m_kurs.group(1))
    cats_list = json.loads(m_cats.group(1))
    if len(kurs_list) != len(cats_list):
        raise RuntimeError(
            f"Panjang array JISDOR tidak cocok: kurs={len(kurs_list)} vs categories={len(cats_list)}"
        )

    out: List[Tuple[str, float]] = []
    for dt_str, val_str in zip(cats_list, kurs_list):
        iso = parse_id_date_str(str(dt_str))
        if not iso:
            continue
        val = round(parse_id_number(str(val_str)), 2)
        if val > 0:
            out.append((iso, val))
    return out


def _extract_aspnet_form_fields(html: str) -> Tuple[Dict[str, str], str]:
    fields: Dict[str, str] = {}
    for inp in re.findall(r"<input\b[^>]*>", html, re.IGNORECASE):
        m_name = re.search(r'\bname="([^"]+)"', inp, re.IGNORECASE)
        if not m_name:
            continue
        name = m_name.group(1)
        m_type = re.search(r'\btype="([^"]+)"', inp, re.IGNORECASE)
        itype = (m_type.group(1) if m_type else "text").lower()
        if itype in ("submit", "button", "image", "reset"):
            continue
        if itype in ("checkbox", "radio") and not re.search(r"\bchecked\b", inp, re.IGNORECASE):
            continue
        m_val = re.search(r'\bvalue="([^"]*)"', inp, re.IGNORECASE)
        fields[name] = html_lib.unescape(m_val.group(1)) if m_val else ""

    m_btn = re.search(r'\bname="([^"]+ButtonCari)"', html)
    if not m_btn:
        raise RuntimeError("Kontrol ButtonCari tidak ditemukan di halaman JISDOR.")
    btn_name = m_btn.group(1)
    prefix = btn_name[: -len("ButtonCari")]
    return fields, prefix


def _fmt_ddmmyyyy(dt: datetime) -> str:
    return dt.strftime("%d/%m/%Y")


def _fmt_ddmmmyy(dt: datetime) -> str:
    return f"{dt.day:02d}-{ENG_MONTH_SHORT[dt.month]}-{str(dt.year)[2:]}"


def scrape_jisdor(
    min_year: int = 2024,
    existing_series: Optional[List[Dict[str, Any]]] = None,
    incremental: bool = False,
) -> Dict[str, Any]:
    t0 = time.time()
    opener = build_opener()
    html_get = fetch_text(opener, URL_JISDOR, timeout=90, retries=2)
    initial_pairs = _extract_jisdor_arrays(html_get)

    merged: Dict[str, float] = {}
    if incremental and existing_series:
        for row in existing_series:
            if row.get("date") and row.get("rate"):
                merged[str(row["date"])] = round(float(row["rate"]), 2)

    for iso, val in initial_pairs:
        if iso >= f"{min_year:04d}-01-01":
            merged[iso] = val

    need_post = True
    start_dt = datetime(min_year, 1, 1)
    today_dt = datetime.now(WITA).replace(tzinfo=None)

    if incremental and existing_series and initial_pairs:
        existing_dates = sorted(r["date"] for r in existing_series if r.get("date"))
        init_min_date = min(iso for iso, _ in initial_pairs)
        if existing_dates and existing_dates[0] <= f"{min_year:04d}-01-05":
            last_existing = existing_dates[-1]
            # If the default 14-day window overlaps with our last stored date, no POST needed!
            if init_min_date <= last_existing:
                need_post = False
            else:
                # Targeted backfill from last_existing - 5 days
                start_dt = datetime.strptime(last_existing, "%Y-%m-%d") - timedelta(days=5)

    if need_post:
        fields, prefix = _extract_aspnet_form_fields(html_get)
        fields[f"{prefix}TextBoxFrom"] = _fmt_ddmmyyyy(start_dt)
        fields[f"{prefix}HiddenFieldDateFrom"] = _fmt_ddmmmyy(start_dt)
        fields[f"{prefix}TextBoxDateTo"] = _fmt_ddmmyyyy(today_dt)
        fields[f"{prefix}HiddenFieldDateTo"] = _fmt_ddmmmyy(today_dt)
        fields[f"{prefix}ButtonCari"] = "Cari"

        payload = urllib.parse.urlencode(fields).encode("utf-8")
        html_post = fetch_text(
            opener,
            URL_JISDOR,
            data=payload,
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Referer": URL_JISDOR,
                "Origin": "https://www.bi.go.id",
            },
            timeout=150,
            retries=2,
        )
        post_pairs = _extract_jisdor_arrays(html_post)
        for iso, val in post_pairs:
            if iso >= f"{min_year:04d}-01-01":
                merged[iso] = val

    sorted_pairs = sorted(merged.items(), key=lambda x: x[0])
    if len(sorted_pairs) < 200:
        raise RuntimeError(
            f"Jumlah data JISDOR >= {min_year} terlalu sedikit ({len(sorted_pairs)}). "
            "Kemungkinan POST rentang tanggal tidak diproses."
        )

    series: List[Dict[str, Any]] = []
    prev_val: Optional[float] = None
    for iso, val in sorted_pairs:
        delta = round(val - prev_val, 2) if prev_val is not None else 0.0
        delta_pct = round((delta / prev_val) * 100.0, 2) if (prev_val and prev_val > 0) else 0.0
        series.append(
            {
                "date": iso,
                "label": format_date_id(iso),
                "short_label": format_date_short_id(iso),
                "year": int(iso[:4]),
                "rate": val,
                "delta": delta,
                "delta_pct": delta_pct,
            }
        )
        prev_val = val

    latest = series[-1]
    prev = series[-2] if len(series) >= 2 else latest
    elapsed = round(time.time() - t0, 1)
    mode_tag = "incremental" if (incremental and not need_post) else "full-post"
    print(
        f"[JISDOR/{mode_tag}] OK: {len(series)} hari kerja ({series[0]['date']} s.d. {latest['date']}, "
        f"terbaru Rp {latest['rate']:,.2f}) dalam {elapsed}s"
    )
    return {
        "name": "Jakarta Interbank Spot Dollar Rate (JISDOR)",
        "unit": "Rp/USD",
        "source_url": URL_JISDOR,
        "count": len(series),
        "latest": latest,
        "previous": prev,
        "series": series,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Scraper Indikator Moneter Bank Indonesia (2024+)")
    parser.add_argument("--min-year", type=int, default=2024, help="Tahun awal scraping (default: 2024)")
    parser.add_argument(
        "--incremental",
        action="store_true",
        help="Gunakan riwayat JISDOR lokal dan hanya ambil pembaruan terbaru jika memungkinkan",
    )
    args = parser.parse_args()

    existing_data: Dict[str, Any] = {}
    if DATA_PATH.exists():
        try:
            existing_data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
        except Exception:
            existing_data = {}

    existing_jisdor = existing_data.get("jisdor", {}).get("series") if existing_data else None

    print(
        f"Memulai scraping 3 indikator moneter Bank Indonesia (>= {args.min_year}, "
        f"mode={'incremental' if args.incremental else 'full'})..."
    )
    t_start = time.time()

    with ThreadPoolExecutor(max_workers=3) as pool:
        fut_birate = pool.submit(scrape_bi_rate, args.min_year)
        fut_inflasi = pool.submit(scrape_inflasi_nasional, args.min_year)
        fut_jisdor = pool.submit(scrape_jisdor, args.min_year, existing_jisdor, args.incremental)

        results: Dict[str, Any] = {}
        ok_count = 0
        for key, fut in (
            ("bi_rate", fut_birate),
            ("inflasi_nasional", fut_inflasi),
            ("jisdor", fut_jisdor),
        ):
            try:
                results[key] = fut.result()
                ok_count += 1
            except Exception as exc:
                prev_block = existing_data.get(key) if isinstance(existing_data, dict) else None
                if prev_block and prev_block.get("series"):
                    print(f"[WARN] {key} gagal diambil ({exc}); mempertahankan data tersimpan sebelumnya.")
                    results[key] = prev_block
                else:
                    raise RuntimeError(f"{key} gagal diambil dan tidak ada data cadangan: {exc}") from exc

    if ok_count == 0:
        print("[ERROR] Seluruh 3 indikator moneter BI gagal diambil.")
        return 1

    bi_rate_res = results["bi_rate"]
    inflasi_res = results["inflasi_nasional"]
    jisdor_res = results["jisdor"]

    now_wita = datetime.now(WITA)
    updated_at_id = f"{now_wita.day} {BULAN_ID[now_wita.month]} {now_wita.year}, {now_wita.strftime('%H:%M')} WITA"
    payload = {
        "updated_at": updated_at_id,
        "updated_at_id": updated_at_id,
        "updated_at_iso": now_wita.isoformat(),
        "source": "Bank Indonesia (www.bi.go.id)",
        "range_start": f"{args.min_year:04d}-01-01",
        "bi_rate": bi_rate_res,
        "inflasi_nasional": inflasi_res,
        "jisdor": jisdor_res,
    }

    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = DATA_PATH.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp_path, DATA_PATH)

    total_elapsed = round(time.time() - t_start, 1)
    print(f"SELESAI dalam {total_elapsed}s -> tersimpan di {DATA_PATH} ({DATA_PATH.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
