"""
Scraper Resmi BPS Provinsi Sulawesi Tenggara
Tabel: [Seri 2010] Laju Pertumbuhan (y-on-y) PDRB Menurut Kabupaten/Kota (Persen)
URL  : https://sultra.bps.go.id/id/statistics-table/2/NjI3IzI=/-seri-2010--laju-pertumbuhan--y-on-y--pdrb-menurut-kabupaten-kota--persen-.html

Menarik seluruh tahun tersedia (2023 - 2026) untuk 17 Kabupaten/Kota se-Sultra
(Triwulan I, II, III, IV, dan Tahunan) lalu menyimpannya ke data/bps_pdrb_yoy_kabkota.json.
"""

import os
import re
import json
import urllib.request
from datetime import datetime, timezone, timedelta

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
os.makedirs(DATA_DIR, exist_ok=True)
OUT_FILE = os.path.join(DATA_DIR, "bps_pdrb_yoy_kabkota.json")

TABLE_ID = "NjI3IzI="  # 627#2
VAR_ID = 627
BPS_URL = "https://sultra.bps.go.id/id/statistics-table/2/NjI3IzI=/-seri-2010--laju-pertumbuhan--y-on-y--pdrb-menurut-kabupaten-kota--persen-.html"

PENGELUARAN_TABLE_ID = "NDU0IzI="  # 454#2
PENGELUARAN_VAR_ID = 454
PENGELUARAN_VERVAR_ID = 8  # "PDRB Pengeluaran"
PENGELUARAN_BPS_URL = "https://sultra.bps.go.id/id/statistics-table/2/NDU0IzI=/-seri-2010--pertumbuhan-ekonomi-menurut-pengeluaran--y-o-y---persen-.html"
PENGELUARAN_QUARTER_MAP = [
    (319, 1),
    (320, 2),
    (321, 3),
    (322, 4),
]
PENGELUARAN_ANNUAL_TURVAR = 323

DEFAULT_ACTION_ID = "40aa0e277138bb29bcbcd63375edee677219577bb0"

WITA_TZ = timezone(timedelta(hours=8))
MONTHS_ID = [
    "", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
]

HEADERS_GET = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept-Language": "id-ID,id;q=0.9",
}

QUARTER_MAP = [
    (31, 1, "TW I", "Triwulan I"),
    (32, 2, "TW II", "Triwulan II"),
    (33, 3, "TW III", "Triwulan III"),
    (34, 4, "TW IV", "Triwulan IV"),
]
ANNUAL_TURTAHUN_VAL = 35


def format_region_display(code: int, raw_label: str) -> str:
    label = (raw_label or "").strip()
    if code in (7471, 7472):
        return label if label.startswith("Kota ") else f"Kota {label}"
    return label if label.startswith("Kab.") or label.startswith("Kabupaten") else f"Kab. {label}"


def format_last_update_id(raw_ts: str) -> str:
    if not raw_ts:
        return "-"
    try:
        dt = datetime.strptime(raw_ts.strip()[:19], "%Y-%m-%d %H:%M:%S")
        return f"{dt.day} {MONTHS_ID[dt.month]} {dt.year}"
    except Exception:
        return raw_ts


def discover_get_data_table_action(html_body: str) -> str:
    """Temukan otomatis Next-Action ID 'getDataTable' dari chunk JS BPS jika hash berubah."""
    scripts = list(dict.fromkeys(re.findall(r"/_next/static/chunks/[^\"\\]+\.js", html_body)))
    visited = set()
    queue = list(scripts)
    while queue:
        s = queue.pop(0)
        if s in visited:
            continue
        visited.add(s)
        try:
            url = s if s.startswith("http") else f"https://sultra.bps.go.id{s}"
            js = urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS_GET), timeout=12).read().decode("utf-8", errors="ignore")
            m = re.search(r'createServerReference\)\("([0-9a-f]{40,44})",[^,]+,[^,]+,[^,]+,"getDataTable"\)', js)
            if m:
                return m.group(1)
            # Follow lazy chunk references for table viewer (2866 / 89746)
            for tag in ("2866", "89746"):
                idx = js.find(tag)
                if idx != -1:
                    for cp in re.findall(r"static/chunks/[^\"\\]+\.js", js[max(0, idx - 30):idx + 350]):
                        full_cp = f"/_next/{cp}"
                        if full_cp not in visited:
                            queue.append(full_cp)
        except Exception:
            continue
    return DEFAULT_ACTION_ID


def fetch_ssr_initial_payload(bps_url: str = BPS_URL):
    req = urllib.request.Request(bps_url, headers=HEADERS_GET)
    html_body = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
    chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', html_body, flags=re.S)
    full = "".join(json.loads('"' + c + '"') for c in chunks if c)
    dec = json.JSONDecoder()

    def extract_json_after(key_marker: str):
        pos = full.find(key_marker)
        if pos == -1:
            return None
        obj, _ = dec.raw_decode(full, pos + len(key_marker))
        return obj

    list_tahun = extract_json_after('"listTahun":') or []
    vervar = extract_json_after('"vervar":') or []
    var_info = extract_json_after('"var":') or []
    datacontent = extract_json_after('"datacontent":') or {}
    tahun_ssr = extract_json_after('"tahun":') or []
    m_upd = re.search(r'"last_update":"([^"]+)"', full)
    last_update = m_upd.group(1) if m_upd else ""

    return {
        "html_body": html_body,
        "list_tahun": list_tahun,
        "vervar": vervar,
        "var_info": var_info[0] if var_info else {},
        "ssr_year": str(tahun_ssr[0]["label"]) if tahun_ssr else "",
        "ssr_th_id": int(tahun_ssr[0]["val"]) if tahun_ssr else None,
        "ssr_datacontent": datacontent,
        "last_update": last_update,
    }


def fetch_year_via_action(action_id: str, th_id: int, table_id: str = TABLE_ID, bps_url: str = BPS_URL) -> dict:
    headers = {
        "Next-Action": action_id,
        "Content-Type": "text/plain;charset=UTF-8",
        "Accept": "text/x-component",
        "User-Agent": HEADERS_GET["User-Agent"],
    }
    body = json.dumps([{"locale": "id", "id": table_id, "year": str(th_id)}]).encode("utf-8")
    req = urllib.request.Request(bps_url, data=body, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=20) as resp:
        txt = resp.read().decode("utf-8", errors="ignore")
    idx = txt.find('1:{"status":true')
    if idx == -1:
        raise RuntimeError(f"Format respon Next-Action tidak dikenali untuk table={table_id}, th_id={th_id}")
    parsed = json.loads(txt[idx + 2:])
    return parsed.get("response", {})


def scrape_pdrb_pengeluaran_sultra(target_years: list, action_id: str) -> dict:
    """Tarik baris 'PDRB Pengeluaran' (vervar=8) dari tabel BPS Sultra NDU0IzI= (var_id=454)."""
    print("\n=== Scraping PDRB Pengeluaran Provinsi Sultra (y-o-y, %) [NDU0IzI=] ===")
    ssr = fetch_ssr_initial_payload(PENGELUARAN_BPS_URL)
    target_set = {str(y) for y in target_years}
    list_tahun = sorted(
        [{"th": str(x["th"]), "th_id": int(x["th_id"])} for x in ssr["list_tahun"] if str(x["th"]) in target_set],
        key=lambda x: int(x["th"]),
    )
    vervar_match = [v for v in ssr["vervar"] if int(v["val"]) == PENGELUARAN_VERVAR_ID]
    row_label = vervar_match[0]["label"].strip() if vervar_match else "PDRB Pengeluaran"
    last_update = ssr["last_update"]

    q_vals = {}
    a_vals = {}
    for item in list_tahun:
        y_str = item["th"]
        th_id = item["th_id"]
        if ssr["ssr_th_id"] == th_id and ssr["ssr_datacontent"]:
            dc = ssr["ssr_datacontent"]
            src_mode = "SSR"
        else:
            try:
                resp = fetch_year_via_action(action_id, th_id, table_id=PENGELUARAN_TABLE_ID, bps_url=PENGELUARAN_BPS_URL)
            except Exception:
                action_id = discover_get_data_table_action(ssr["html_body"])
                resp = fetch_year_via_action(action_id, th_id, table_id=PENGELUARAN_TABLE_ID, bps_url=PENGELUARAN_BPS_URL)
            dc = resp.get("datacontent", {})
            src_mode = "Server Action"

        found_q = []
        for tv_val, q_num in PENGELUARAN_QUARTER_MAP:
            k = f"{PENGELUARAN_VERVAR_ID}{PENGELUARAN_VAR_ID}{tv_val}{th_id}0"
            if k in dc and dc[k] is not None:
                q_vals[f"{y_str}-Q{q_num}"] = round(float(dc[k]), 2)
                found_q.append(f"Q{q_num}={q_vals[f'{y_str}-Q{q_num}']}")
        ak = f"{PENGELUARAN_VERVAR_ID}{PENGELUARAN_VAR_ID}{PENGELUARAN_ANNUAL_TURVAR}{th_id}0"
        ann_txt = "-"
        if ak in dc and dc[ak] is not None:
            a_vals[y_str] = round(float(dc[ak]), 2)
            ann_txt = str(a_vals[y_str])
        print(f"  [OK] Tahun {y_str} ({src_mode}): {', '.join(found_q)} | Tahunan={ann_txt}")

    return {
        "nama": "PDRB Pengeluaran (Sultra)",
        "nama_bps": row_label,
        "bps_url": PENGELUARAN_BPS_URL,
        "table_id": PENGELUARAN_TABLE_ID,
        "var_id": PENGELUARAN_VAR_ID,
        "last_update": last_update,
        "last_update_id": format_last_update_id(last_update),
        "quarterly": q_vals,
        "annual": a_vals,
    }


def scrape_bps_pdrb_sultra():
    print("=== Scraping PDRB Laju Pertumbuhan (y-on-y) 17 Kab/Kota BPS Sultra ===")
    ssr = fetch_ssr_initial_payload()
    list_tahun = sorted(
        [{"th": str(x["th"]), "th_id": int(x["th_id"])} for x in ssr["list_tahun"]],
        key=lambda x: int(x["th"]),
    )
    vervar = sorted(ssr["vervar"], key=lambda x: int(x["val"]))
    var_info = ssr["var_info"]
    last_update = ssr["last_update"]

    print(f"  Wilayah ditemukan: {len(vervar)} Kab/Kota")
    print(f"  Tahun tersedia   : {[x['th'] for x in list_tahun]}")

    action_id = DEFAULT_ACTION_ID
    year_datacontent = {}

    for item in list_tahun:
        y_str = item["th"]
        th_id = item["th_id"]
        if ssr["ssr_th_id"] == th_id and ssr["ssr_datacontent"]:
            year_datacontent[y_str] = ssr["ssr_datacontent"]
            print(f"  [OK] Tahun {y_str} (th_id={th_id}): {len(ssr['ssr_datacontent'])} sel (SSR)")
            continue

        try:
            resp = fetch_year_via_action(action_id, th_id)
        except Exception:
            print(f"  [INFO] Menemukan ulang Next-Action ID terbaru BPS Sultra...")
            action_id = discover_get_data_table_action(ssr["html_body"])
            resp = fetch_year_via_action(action_id, th_id)

        dc = resp.get("datacontent", {})
        if resp.get("last_update") and not last_update:
            last_update = resp["last_update"]
        year_datacontent[y_str] = dc
        print(f"  [OK] Tahun {y_str} (th_id={th_id}): {len(dc)} sel (Server Action)")

    # Bangun daftar seluruh periode triwulanan yang memiliki data valid
    quarters = []
    annual_years = []
    for item in list_tahun:
        y_str = item["th"]
        th_id = item["th_id"]
        dc = year_datacontent.get(y_str, {})
        for tt_val, q_num, q_short, q_long in QUARTER_MAP:
            has_any = any(f"{int(v['val'])}{VAR_ID}0{th_id}{tt_val}" in dc for v in vervar)
            if has_any:
                quarters.append({
                    "key": f"{y_str}-Q{q_num}",
                    "tahun": int(y_str),
                    "triwulan": q_num,
                    "label_singkat": f"{q_short} {y_str}",
                    "label_sumbu": f"TW {['','I','II','III','IV'][q_num]}'{y_str[2:]}",
                    "label_lengkap": f"{q_long} {y_str}",
                })
        has_annual = any(f"{int(v['val'])}{VAR_ID}0{th_id}{ANNUAL_TURTAHUN_VAL}" in dc for v in vervar)
        if has_annual:
            annual_years.append(int(y_str))

    # Bangun struktur per wilayah (17 Kab/Kota)
    regions = []
    latest_q_key = quarters[-1]["key"] if quarters else ""
    prev_q_key = quarters[-2]["key"] if len(quarters) >= 2 else ""
    latest_annual_yr = str(annual_years[-1]) if annual_years else ""

    for v in vervar:
        code = int(v["val"])
        raw_lbl = v["label"].strip()
        disp_name = format_region_display(code, raw_lbl)
        q_vals = {}
        a_vals = {}
        for item in list_tahun:
            y_str = item["th"]
            th_id = item["th_id"]
            dc = year_datacontent.get(y_str, {})
            for tt_val, q_num, _, _ in QUARTER_MAP:
                k = f"{code}{VAR_ID}0{th_id}{tt_val}"
                if k in dc and dc[k] is not None:
                    q_vals[f"{y_str}-Q{q_num}"] = round(float(dc[k]), 2)
            ak = f"{code}{VAR_ID}0{th_id}{ANNUAL_TURTAHUN_VAL}"
            if ak in dc and dc[ak] is not None:
                a_vals[y_str] = round(float(dc[ak]), 2)

        latest_val = q_vals.get(latest_q_key)
        prev_val = q_vals.get(prev_q_key)
        delta_q = round(latest_val - prev_val, 2) if (latest_val is not None and prev_val is not None) else None

        regions.append({
            "code": code,
            "nama_bps": raw_lbl,
            "nama": disp_name,
            "tipe": "Kota" if code in (7471, 7472) else "Kabupaten",
            "quarterly": q_vals,
            "annual": a_vals,
            "latest_q_val": latest_val,
            "prev_q_val": prev_val,
            "delta_q": delta_q,
            "latest_annual_val": a_vals.get(latest_annual_yr),
        })

    # Tarik angka resmi PDRB Pengeluaran Provinsi Sulawesi Tenggara (tabel NDU0IzI=) sebagai pembanding utama
    sultra_pengeluaran = scrape_pdrb_pengeluaran_sultra([x["th"] for x in list_tahun], action_id)

    raw_note = (var_info.get("note") or "").replace("<br>", " ").replace("\n", " ").strip()
    clean_note = re.sub(r"\s+", " ", raw_note)
    now_wita = datetime.now(WITA_TZ)

    payload = {
        "metadata": {
            "judul": var_info.get("label") or "[Seri 2010] Laju Pertumbuhan (y-on-y) PDRB Menurut Kabupaten/Kota",
            "satuan": var_info.get("unit") or "Persen",
            "sumber": "Badan Pusat Statistik (BPS) Provinsi Sulawesi Tenggara",
            "bps_url": BPS_URL,
            "pdrb_pengeluaran_url": PENGELUARAN_BPS_URL,
            "table_id": TABLE_ID,
            "var_id": VAR_ID,
            "last_update": last_update,
            "last_update_id": format_last_update_id(last_update),
            "pdrb_pengeluaran_last_update_id": sultra_pengeluaran.get("last_update_id", "-"),
            "waktu_ekstraksi": now_wita.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
            "waktu_pembaruan_id": f"{now_wita.day} {MONTHS_ID[now_wita.month]} {now_wita.year}, {now_wita.strftime('%H:%M')} WITA",
            "tahun_tersedia": [int(x["th"]) for x in list_tahun],
            "periode_terkini_key": latest_q_key,
            "periode_terkini_label": quarters[-1]["label_lengkap"] if quarters else "-",
            "tahun_tahunan_terkini": annual_years[-1] if annual_years else None,
            "total_wilayah": len(regions),
            "catatan": clean_note,
        },
        "quarters": quarters,
        "annual_years": annual_years,
        "sultra_pdrb_pengeluaran": sultra_pengeluaran,
        "regions": regions,
    }

    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"\n[SUKSES] Data PDRB YoY 17 Kab/Kota ({len(quarters)} triwulan + {len(annual_years)} tahunan) tersimpan ke {OUT_FILE}")
    print(f"  Periode terkini: {payload['metadata']['periode_terkini_label']} | Rilis BPS: {payload['metadata']['last_update_id']}")
    ranked = sorted([r for r in regions if r["latest_q_val"] is not None], key=lambda x: x["latest_q_val"], reverse=True)
    if ranked:
        print(f"  Tertinggi      : {ranked[0]['nama']} ({ranked[0]['latest_q_val']:+.2f}%)")
        print(f"  Terendah       : {ranked[-1]['nama']} ({ranked[-1]['latest_q_val']:+.2f}%)")


if __name__ == "__main__":
    scrape_bps_pdrb_sultra()
