#!/usr/bin/env python3
"""
Scraper Resmi BPS Republik Indonesia — Pertumbuhan Ekonomi Nasional (PDB Seri 2010)
URL: https://www.bps.go.id/id/statistics-table/2/MTA0IzI=/pertumbuhan-ekonomi--triwulan-iii-2026.html

Menarik baris "C. PRODUK DOMESTIK BRUTO" (vervar=99003, var_id=104) dari tahun 2024 s.d. terbaru
untuk Laju Pertumbuhan (y-on-y, %), serta menyimpan c-to-c dan q-to-q sebagai pelengkap metadata.
Hasil disimpan ke data/bps_pdb_nasional_2024_2026.json.
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = BASE_DIR / "data" / "bps_pdb_nasional_2024_2026.json"

TABLE_ID = "MTA0IzI="  # 104#2
VAR_ID = 104
VERVAR_PDB = 99003  # "C. PRODUK DOMESTIK BRUTO"
TURVAR_YOY = 5
TURVAR_CTOC = 3
TURVAR_QTOQ = 4

BPS_URL = "https://www.bps.go.id/id/statistics-table/2/MTA0IzI=/pertumbuhan-ekonomi--triwulan-iii-2026.html"
DEFAULT_ACTION_ID = "40aa0e277138bb29bcbcd63375edee677219577bb0"

WITA_TZ = timezone(timedelta(hours=8))
BULAN_ID = [
    "", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]

QUARTER_MAP = [
    (31, 1, "TW I", "Triwulan I"),
    (32, 2, "TW II", "Triwulan II"),
    (33, 3, "TW III", "Triwulan III"),
    (34, 4, "TW IV", "Triwulan IV"),
]
ANNUAL_TURTAHUN = 35

HEADERS_GET = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8",
}


def discover_get_data_table_action(html_body: str) -> str:
    """Temukan otomatis Next-Action ID 'getDataTable' dari chunk JS BPS RI."""
    scripts = list(dict.fromkeys(re.findall(r"/_next/static/chunks/[^\"\\]+\.js", html_body)))
    visited = set()
    queue = list(scripts)
    while queue:
        s = queue.pop(0)
        if s in visited:
            continue
        visited.add(s)
        try:
            url = s if s.startswith("http") else f"https://www.bps.go.id{s}"
            req = urllib.request.Request(url, headers=HEADERS_GET)
            js = urllib.request.urlopen(req, timeout=15).read().decode("utf-8", errors="ignore")
            m = re.search(
                r'createServerReference\)\("([0-9a-f]{40,44})",[^,]+,[^,]+,[^,]+,"getDataTable"\)',
                js,
            )
            if m:
                return m.group(1)
            for tag in ("2866", "89746"):
                idx = js.find(tag)
                if idx != -1:
                    for cp in re.findall(r"static/chunks/[^\"\\]+\.js", js[max(0, idx - 30) : idx + 350]):
                        full_cp = f"/_next/{cp}"
                        if full_cp not in visited:
                            queue.append(full_cp)
        except Exception:
            continue
    return DEFAULT_ACTION_ID


def fetch_ssr_payload(url: str = BPS_URL) -> Dict[str, Any]:
    req = urllib.request.Request(url, headers=HEADERS_GET)
    html_body = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", errors="ignore")
    chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', html_body, flags=re.S)
    full = "".join(json.loads('"' + c + '"') for c in chunks if c)
    dec = json.JSONDecoder()

    def extract_after(marker: str):
        pos = full.find(marker)
        if pos == -1:
            return None
        obj, _ = dec.raw_decode(full, pos + len(marker))
        return obj

    list_tahun = extract_after('"listTahun":') or []
    datacontent = extract_after('"datacontent":') or {}
    tahun_ssr = extract_after('"tahun":') or []
    m_upd = re.search(r'"last_update":"([^"]+)"', full)
    last_update = m_upd.group(1) if m_upd else ""

    return {
        "html_body": html_body,
        "list_tahun": list_tahun,
        "ssr_year": str(tahun_ssr[0]["label"]) if tahun_ssr else "",
        "ssr_th_id": int(tahun_ssr[0]["val"]) if tahun_ssr else None,
        "ssr_datacontent": datacontent,
        "last_update": last_update,
    }


def fetch_year_via_action(action_id: str, th_id: int) -> Dict[str, Any]:
    headers = {
        "Next-Action": action_id,
        "Content-Type": "text/plain;charset=UTF-8",
        "Accept": "text/x-component",
        "User-Agent": HEADERS_GET["User-Agent"],
    }
    body = json.dumps([{"locale": "id", "id": TABLE_ID, "year": str(th_id)}]).encode("utf-8")
    req = urllib.request.Request(BPS_URL, data=body, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=30) as resp:
        txt = resp.read().decode("utf-8", errors="ignore")
    idx = txt.find('1:{"status":true')
    if idx == -1:
        raise RuntimeError(f"Format respon Next-Action tidak dikenali untuk th_id={th_id}")
    parsed = json.loads(txt[idx + 2 :])
    return parsed.get("response", {})


def _to_float(val: Any) -> Optional[float]:
    if val is None or val == "" or val == "-":
        return None
    try:
        return round(float(val), 2)
    except Exception:
        return None


def main(min_year: int = 2024) -> int:
    print(f"Memulai scraping Pertumbuhan Ekonomi Nasional (PDB BPS RI >= {min_year})...")
    ssr = fetch_ssr_payload()
    target_years = sorted(
        [
            {"th": str(x["th"]), "th_id": int(x["th_id"])}
            for x in ssr["list_tahun"]
            if str(x.get("th", "")).isdigit() and int(x["th"]) >= min_year
        ],
        key=lambda x: int(x["th"]),
    )
    if not target_years:
        raise RuntimeError("listTahun >= 2024 tidak ditemukan dari BPS RI.")

    action_id = discover_get_data_table_action(ssr["html_body"])
    print(f"Tahun ditemukan: {[y['th'] for y in target_years]} | action_id={action_id}")

    series: List[Dict[str, Any]] = []
    annual: Dict[str, float] = {}

    for y_info in target_years:
        yr_str = y_info["th"]
        th_id = y_info["th_id"]
        if th_id == ssr["ssr_th_id"]:
            dc = ssr["ssr_datacontent"]
        else:
            resp = fetch_year_via_action(action_id, th_id)
            dc = resp.get("datacontent") or {}

        for tt_val, q_num, q_short, q_long in QUARTER_MAP:
            yoy = _to_float(dc.get(f"{VERVAR_PDB}{VAR_ID}{TURVAR_YOY}{th_id}{tt_val}"))
            if yoy is None:
                continue
            ctoc = _to_float(dc.get(f"{VERVAR_PDB}{VAR_ID}{TURVAR_CTOC}{th_id}{tt_val}"))
            qtoq = _to_float(dc.get(f"{VERVAR_PDB}{VAR_ID}{TURVAR_QTOQ}{th_id}{tt_val}"))
            series.append(
                {
                    "key": f"{yr_str}-Q{q_num}",
                    "year": int(yr_str),
                    "quarter": q_num,
                    "short_label": f"{q_short}'{yr_str[2:]}",
                    "label": f"{q_long} {yr_str}",
                    "yoy": yoy,
                    "ctoc": ctoc,
                    "qtoq": qtoq,
                }
            )

        ann_val = _to_float(dc.get(f"{VERVAR_PDB}{VAR_ID}{TURVAR_YOY}{th_id}{ANNUAL_TURTAHUN}"))
        if ann_val is not None:
            annual[yr_str] = ann_val
        print(f"  [{yr_str}] triwulan={(sum(1 for r in series if r['year'] == int(yr_str)))} | tahunan={ann_val}")

    if len(series) < 4:
        raise RuntimeError(f"Jumlah data triwulan PDB terlalu sedikit ({len(series)}).")

    # Compute delta vs previous quarter (in percentage points)
    for i, row in enumerate(series):
        if i == 0:
            row["delta"] = 0.0
        else:
            row["delta"] = round(row["yoy"] - series[i - 1]["yoy"], 2)

    latest = series[-1]
    prev = series[-2] if len(series) >= 2 else latest
    now_wita = datetime.now(WITA_TZ)
    updated_at_id = f"{now_wita.day} {BULAN_ID[now_wita.month]} {now_wita.year}, {now_wita.strftime('%H:%M')} WITA"

    last_update_bps_id = "-"
    if ssr["last_update"]:
        try:
            dt_bps = datetime.strptime(ssr["last_update"].strip()[:19], "%Y-%m-%d %H:%M:%S")
            last_update_bps_id = f"{dt_bps.day} {BULAN_ID[dt_bps.month]} {dt_bps.year}"
        except Exception:
            last_update_bps_id = ssr["last_update"]

    payload = {
        "updated_at": updated_at_id,
        "updated_at_id": updated_at_id,
        "updated_at_iso": now_wita.isoformat(),
        "source": "Badan Pusat Statistik (BPS RI)",
        "source_url": BPS_URL,
        "bps_last_update": ssr["last_update"],
        "bps_last_update_id": last_update_bps_id,
        "range_start": f"{min_year}-Q1",
        "count": len(series),
        "latest": latest,
        "previous": prev,
        "annual": annual,
        "series": series,
    }

    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = DATA_PATH.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp_path, DATA_PATH)

    print(
        f"SELESAI: {len(series)} triwulan ({series[0]['key']} s.d. {latest['key']}, "
        f"terbaru {latest['yoy']:.2f}% y-on-y) -> {DATA_PATH}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
