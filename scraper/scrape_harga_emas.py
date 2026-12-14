#!/usr/bin/env python3
"""
Scraper Harga Emas Indonesia & Dunia dari https://harga-emas.org/
Menarik:
1. Deret historis harian Harga Beli & Buyback Emas (IDR/gram) dari 2024 s.d. hari ini
   beserta performa multi-periode (1H, 1M, 1B, 6B, 1T, 3T, 5T).
2. Harga Spot Emas Dunia (Gram, Ounce, Kilogram) dalam USD & IDR beserta perubahan harian.
3. Tabel Pecahan Logam Mulia Antam & Pegadaian (0,5 gr s.d. 1.000 gr).

Menyimpan hasil bersih ke data/harga_emas.json.
"""

import os
import re
import sys
import json
import urllib.request
from datetime import datetime, timedelta, timezone

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
os.makedirs(DATA_DIR, exist_ok=True)
OUT_FILE = os.path.join(DATA_DIR, "harga_emas.json")

SOURCE_URL = "https://harga-emas.org/"
WITA_TZ = timezone(timedelta(hours=8))
MONTHS_ID = [
    "", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
]

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8",
}


def parse_id_number(raw: str):
    """Parse angka format Indonesia seperti '2.196.882,51' atau '-11.313,15' menjadi float."""
    if not raw:
        return None
    s = re.sub(r"[^\d,.\-+]", "", raw.strip())
    if not s:
        return None
    # Format Indonesia: titik pemisah ribuan, koma desimal
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    else:
        # Jika ada titik ribuan seperti '2.690.000' (3 digit setelah titik)
        if re.search(r"\.\d{3}($|\.)", s):
            s = s.replace(".", "")
    try:
        return float(s)
    except Exception:
        return None


def split_val_and_delta(cell_text: str):
    """Urai sel seperti '2.196.882,51 ( -11.313,15 )' -> (2196882.51, -11313.15)."""
    m = re.match(r"^\s*([^\(]+?)\s*(?:\(\s*([^\)]+?)\s*\))?\s*$", cell_text or "")
    if not m:
        return None, None
    val = parse_id_number(m.group(1))
    delta = parse_id_number(m.group(2)) if m.group(2) else None
    return val, delta


def strip_tags(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s or "")).strip()


def format_iso_wita_id(iso_str: str) -> str:
    if not iso_str:
        return "-"
    try:
        s = iso_str.replace("Z", "+00:00")
        dt = datetime.fromisoformat(s).astimezone(WITA_TZ)
        return f"{dt.day} {MONTHS_ID[dt.month]} {dt.year}, {dt.strftime('%H:%M')} WITA"
    except Exception:
        return iso_str


def scrape_harga_emas():
    print(f"=== Scraping Harga Emas dari {SOURCE_URL} ===")
    req = urllib.request.Request(SOURCE_URL, headers=HEADERS)
    html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")

    # 1. Ekstrak goldPriceHistoryData dari payload SSR Next.js (__next_f)
    chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', html, flags=re.S)
    full_next = "".join(json.loads('"' + c + '"') for c in chunks if c)

    marker = '"goldPriceHistoryData":'
    pos = full_next.find(marker)
    if pos == -1:
        raise RuntimeError("Payload 'goldPriceHistoryData' tidak ditemukan di harga-emas.org")
    dec = json.JSONDecoder()
    gold_hist_obj, _ = dec.raw_decode(full_next, pos + len(marker))

    current_raw = gold_hist_obj.get("current") or {}
    history_raw = gold_hist_obj.get("history") or []

    # Normalisasi & dedup deret harian per tanggal YYYY-MM-DD (urut kronologis naik)
    by_date = {}
    for item in history_raw:
        upd = str(item.get("updated_at") or "")
        if len(upd) < 10:
            continue
        date_iso = upd[:10]
        sell = item.get("sell")
        buy = item.get("buy")
        if sell is None or buy is None:
            continue
        # Pertahankan entri terbaru jika tanggal sama muncul dua kali (intraday vs midnight)
        if date_iso not in by_date or len(upd) > len(by_date[date_iso]["_raw_ts"]):
            by_date[date_iso] = {
                "d": date_iso,
                "sell": int(round(float(sell))),
                "buy": int(round(float(buy))),
                "_raw_ts": upd,
            }

    history_daily = [
        {"d": v["d"], "sell": v["sell"], "buy": v["buy"]}
        for _, v in sorted(by_date.items(), key=lambda kv: kv[0])
    ]
    if not history_daily:
        raise RuntimeError("Deret historis harian harga emas kosong!")

    # 2. Ekstrak tabel HTML (Spot Dunia & Pecahan Antam/Pegadaian)
    tables = re.findall(r"<table[^>]*>.*?</table>", html, flags=re.S | re.I)

    spot_table = []
    if len(tables) >= 1:
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", tables[0], flags=re.S | re.I):
            cells = [strip_tags(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, flags=re.S | re.I)]
            if len(cells) >= 3 and cells[0].lower() != "satuan":
                usd_val, usd_delta = split_val_and_delta(cells[1])
                idr_val, idr_delta = split_val_and_delta(cells[2])
                if usd_val is not None and idr_val is not None:
                    spot_table.append({
                        "satuan": cells[0],
                        "usd": round(usd_val, 2),
                        "usd_delta": round(usd_delta, 2) if usd_delta is not None else 0.0,
                        "idr": round(idr_val, 2),
                        "idr_delta": round(idr_delta, 2) if idr_delta is not None else 0.0,
                    })

    denominations = []
    antam_note = ""
    pegadaian_note = ""
    antam_buyback_1g = None
    if len(tables) >= 2:
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", tables[1], flags=re.S | re.I):
            cells = [strip_tags(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, flags=re.S | re.I)]
            if len(cells) >= 3:
                w_raw = cells[0]
                if w_raw.lower() in ("satuan", "gram"):
                    continue
                if w_raw == "":
                    antam_note = cells[1]
                    pegadaian_note = cells[2]
                    m_bb = re.search(r"Rp\s*([\d.]+)", antam_note)
                    if m_bb:
                        antam_buyback_1g = int(m_bb.group(1).replace(".", ""))
                    continue
                w_num = parse_id_number(w_raw)
                antam_p = parse_id_number(cells[1])
                peg_p = parse_id_number(cells[2])
                if w_num is not None:
                    denominations.append({
                        "gram": w_num,
                        "label": f"{w_raw.replace('.', ',')} gr",
                        "antam": int(round(antam_p)) if antam_p is not None else None,
                        "pegadaian": int(round(peg_p)) if peg_p is not None else None,
                    })

    # Urutkan pecahan dari terkecil (0,5 gr) ke terbesar (1.000 gr)
    denominations.sort(key=lambda x: x["gram"])

    antam_1g = next((d["antam"] for d in denominations if abs(d["gram"] - 1.0) < 1e-6), None)
    pegadaian_1g = next((d["pegadaian"] for d in denominations if abs(d["gram"] - 1.0) < 1e-6), None)

    spot_gram = next((s for s in spot_table if "gram" in s["satuan"].lower()), {})
    spot_oz = next((s for s in spot_table if "ounce" in s["satuan"].lower()), {})
    kurs_implied = None
    if spot_gram.get("idr") and spot_gram.get("usd"):
        kurs_implied = int(round(spot_gram["idr"] / spot_gram["usd"]))

    now_wita = datetime.now(WITA_TZ)
    updated_iso = current_raw.get("updated_at") or now_wita.isoformat()
    sell_now = int(round(float(current_raw.get("sell") or history_daily[-1]["sell"])))
    buy_now = int(round(float(current_raw.get("buy") or history_daily[-1]["buy"])))
    mid_now = int(round(float(current_raw.get("midPrice") or ((sell_now + buy_now) / 2))))
    pc = current_raw.get("priceChanges") or {}

    payload = {
        "metadata": {
            "sumber": "Harga-Emas.org",
            "tautan": SOURCE_URL,
            "updated_at": updated_iso,
            "updated_at_wita_id": format_iso_wita_id(updated_iso),
            "waktu_ekstraksi": now_wita.isoformat(),
            "periode_mulai": history_daily[0]["d"],
            "periode_selesai": history_daily[-1]["d"],
            "total_hari": len(history_daily),
            "antam_note": antam_note,
            "pegadaian_note": pegadaian_note,
        },
        "current": {
            "sell_1g": sell_now,
            "buy_1g": buy_now,
            "mid_1g": mid_now,
            "spread_1g": sell_now - buy_now,
            "antam_1g": antam_1g,
            "antam_buyback_1g": antam_buyback_1g,
            "pegadaian_1g": pegadaian_1g,
            "spot_idr_gram": spot_gram.get("idr"),
            "spot_idr_gram_delta": spot_gram.get("idr_delta"),
            "spot_usd_gram": spot_gram.get("usd"),
            "spot_usd_oz": spot_oz.get("usd"),
            "spot_usd_oz_delta": spot_oz.get("usd_delta"),
            "kurs_usd_idr": kurs_implied,
            "price_changes": {
                "1d": pc.get("ONE_DAY"),
                "1w": pc.get("ONE_WEEK"),
                "1m": pc.get("ONE_MONTH"),
                "6m": pc.get("SIX_MONTH"),
                "1y": pc.get("ONE_YEAR"),
                "3y": pc.get("THREE_YEAR"),
                "5y": pc.get("FIVE_YEAR"),
            },
        },
        "spot_table": spot_table,
        "denominations": denominations,
        "history": history_daily,
    }

    tmp_path = OUT_FILE + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp_path, OUT_FILE)

    print(f"[SUKSES] Tersimpan ke {OUT_FILE} ({os.path.getsize(OUT_FILE) / 1024:.1f} KB)")
    print(f"  Update       : {payload['metadata']['updated_at_wita_id']}")
    print(f"  Rentang      : {history_daily[0]['d']} s.d. {history_daily[-1]['d']} ({len(history_daily)} hari)")
    print(f"  Harga Beli 1g: Rp {sell_now:,} | Buyback: Rp {buy_now:,}")
    print(f"  Spot Dunia   : Rp {spot_gram.get('idr', 0):,.2f}/gr | USD {spot_oz.get('usd', 0):,.2f}/oz")
    print(f"  Antam 1g     : Rp {antam_1g or 0:,} | Pegadaian 1g: Rp {pegadaian_1g or 0:,} ({len(denominations)} pecahan)")
    return payload


if __name__ == "__main__":
    try:
        scrape_harga_emas()
    except Exception as exc:
        print(f"[ERROR] Gagal scraping harga-emas.org: {exc}")
        sys.exit(1)
