#!/usr/bin/env python3
"""
ORKESTRATOR PEMBARUAN OTOMATIS HARIAN PIHPS BI & SP2KP KEMENDAG (SENIN - JUMAT, 13.00 WITA)
Menjalankan seluruh rantai pembaruan data harga pangan dan kompilasi dashboard AYOMI Sultra:
  1. PIHPS Bank Indonesia (4 tipe pasar, 3 wilayah, 31 komoditas) -> sync_live_pihps_bi.py
  2. Deret Harian Empiris PIHPS BI (inkremental 45 hari terakhir) -> fetch_pihps_daily_history.py --incremental
  3. SP2KP Kementerian Perdagangan RI (17 Kab/Kota se-Sultra)     -> sp2kp_daily_scraper.py
  4. Indikator Moneter Bank Indonesia (BI-Rate, Inflasi, JISDOR)  -> scrape_bi_moneter.py --incremental
  5. Matriks EWS ALPS Bank Indonesia (memakai cache FPKP di CI)   -> generate_ews_alps_data.py
  6. Matriks MH-WMA 17 Kab/Kota & Kuadran Pangan                  -> generate_alps_17_kabkota.py
  7. Kompilasi ulang index.html                                   -> build_index_html.py

Aman dijalankan baik di Mac lokal maupun di GitHub Actions (Ubuntu Linux).
"""

import os
import sys
import json
import subprocess
from datetime import datetime, timedelta, timezone

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
WITA_TZ = timezone(timedelta(hours=8))


def read_snapshot():
    pihps_date, sp2kp_date, pihps_days = "-", "-", 0
    try:
        with open(os.path.join(DATA_DIR, "pihps_sultra_all.json"), "r", encoding="utf-8") as f:
            pihps_date = json.load(f).get("metadata", {}).get("tanggal_terkini_bi", "-")
    except Exception:
        pass
    try:
        with open(os.path.join(DATA_DIR, "pihps_daily_cities_2024_2026.json"), "r", encoding="utf-8") as f:
            pihps_days = json.load(f).get("metadata", {}).get("total_tanggal_unik", 0)
    except Exception:
        pass
    try:
        with open(os.path.join(DATA_DIR, "sp2kp_daily_sultra.json"), "r", encoding="utf-8") as f:
            sp2kp_date = json.load(f).get("metadata", {}).get("tanggal_terkini_id", "-")
    except Exception:
        pass
    return pihps_date, sp2kp_date, pihps_days


def run_step(label, cmd, required=True):
    print(f"\n{'=' * 72}")
    print(f"[LANGKAH] {label}")
    print(f"Perintah : {' '.join(cmd)}")
    print(f"{'=' * 72}")
    env = dict(os.environ)
    env["TZ"] = "Asia/Makassar"
    env["PYTHONUNBUFFERED"] = "1"
    res = subprocess.run(cmd, cwd=BASE_DIR, env=env)
    if res.returncode != 0:
        msg = f"[{'GAGAL' if required else 'WARN'}] {label} selesai dengan exit code {res.returncode}"
        print(msg)
        if required:
            sys.exit(res.returncode)
        return False
    return True


def main():
    now_str = datetime.now(WITA_TZ).strftime("%Y-%m-%d %H:%M:%S WITA")
    print("=" * 72)
    print(f"PIPELINE AUTO-UPDATE HARIAN PIHPS & SP2KP — {now_str}")
    print("=" * 72)

    before_pihps, before_sp2kp, before_days = read_snapshot()
    print(f"Posisi SEBELUM: PIHPS={before_pihps} ({before_days} hari kerja) | SP2KP={before_sp2kp}")

    py = sys.executable

    # 1-4: Scraping sumber resmi (toleransi jika salah satu sementara lambat/maintenance)
    ok_pihps = run_step("1/7 Tarik PIHPS Bank Indonesia (4 tipe pasar)", [py, "scraper/sync_live_pihps_bi.py"], required=False)
    ok_hist = run_step("2/7 Tarik deret harian PIHPS BI (inkremental 45 hari)", [py, "scraper/fetch_pihps_daily_history.py", "--incremental"], required=False)
    ok_sp2kp = run_step("3/7 Tarik SP2KP Kemendag RI (17 Kab/Kota)", [py, "scraper/sp2kp_daily_scraper.py"], required=False)
    ok_moneter = run_step("4/7 Tarik Indikator Moneter BI (inkremental)", [py, "scraper/scrape_bi_moneter.py", "--incremental"], required=False)

    if not ok_pihps and not ok_sp2kp and not ok_moneter:
        print("\n[ERROR] Seluruh sumber data resmi gagal dihubungi. Membatalkan kompilasi.")
        sys.exit(1)

    # 5-7: Hitung ulang analitik MH-WMA / ALPS / Kuadran Pangan dan kompilasi ulang index.html
    run_step("5/7 Hitung ulang Matriks EWS ALPS Bank Indonesia", [py, "scraper/generate_ews_alps_data.py"], required=True)
    run_step("6/7 Hitung ulang MH-WMA 17 Kab/Kota & Kuadran Pangan", [py, "scraper/generate_alps_17_kabkota.py"], required=True)
    run_step("7/7 Kompilasi ulang index.html", [py, "build_index_html.py"], required=True)

    after_pihps, after_sp2kp, after_days = read_snapshot()
    print("\n" + "=" * 72)
    print("RINGKASAN PIPELINE HARIAN PIHPS & SP2KP")
    print(f"  PIHPS BI : {before_pihps} ({before_days} hari) -> {after_pihps} ({after_days} hari) [status={'OK' if ok_pihps and ok_hist else 'PARTIAL'}]")
    print(f"  SP2KP    : {before_sp2kp} -> {after_sp2kp} [status={'OK' if ok_sp2kp else 'PARTIAL'}]")
    print("=" * 72)


if __name__ == "__main__":
    main()
