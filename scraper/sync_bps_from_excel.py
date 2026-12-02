#!/usr/bin/env python3
"""
Sinkronisasi Dataset Inflasi BPS (Headline YoY & 11 Kelompok Pengeluaran YoY/MtM)
langsung dari Kertas Kerja Inflasi FPKP BI & BPS Sultra:
Jangan Diotakatik Kertas Kerja Inflasi TD 2022_Project Integrasi_FPKP ok.xlsx

Memperbarui:
1. data/bps_inflation_2024_2026.json
2. data/bps_inflation_11_groups_2024_2026.json
3. data/bps_inflation_11_groups_mtm_2024_2026.json
"""

import os
import re
import json
import zipfile
import xml.etree.ElementTree as ET

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
SRC_EXCEL = os.path.join(BASE_DIR, "Jangan Diotakatik Kertas Kerja Inflasi TD 2022_Project Integrasi_FPKP ok.xlsx")

BPS_YOY_PATH = os.path.join(DATA_DIR, "bps_inflation_2024_2026.json")
BPS_11_YOY_PATH = os.path.join(DATA_DIR, "bps_inflation_11_groups_2024_2026.json")
BPS_11_MTM_PATH = os.path.join(DATA_DIR, "bps_inflation_11_groups_mtm_2024_2026.json")

CITY_TO_EXCEL = {
    "sultra": "SULTRA",
    "kendari": "KENDARI",
    "baubau": "BAUBAU",
    "kolaka": "KOLAKA",
    "konawe": "KONAWE",
}


def load_excel_sheets(src_path):
    ns = {
        "m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
        "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    }
    with zipfile.ZipFile(src_path, "r") as z:
        root = ET.fromstring(z.read("xl/workbook.xml"))
        rels = {r.attrib["Id"]: r.attrib["Target"] for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
        shared_strings = []
        if "xl/sharedStrings.xml" in z.namelist():
            ss_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in ss_root.findall(".//{http://schemas.openxmlformats.org/spreadsheetml/2006/main}si"):
                shared_strings.append(
                    "".join(t.text or "" for t in si.findall(".//{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t"))
                )

        def get_val(c):
            t = c.attrib.get("t")
            v = c.find("m:v", ns)
            if v is None:
                return None
            val = v.text
            if t == "s" and val and val.isdigit():
                idx = int(val)
                if idx < len(shared_strings):
                    return shared_strings[idx]
            return val

        def read_sheet_codes(sname):
            sid = next(
                s.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
                for s in root.findall(".//m:sheet", ns)
                if s.attrib["name"] == sname
            )
            sh = ET.fromstring(z.read("xl/" + rels[sid]))
            rows = sh.findall(".//m:row", ns)
            r1, r2 = {}, {}
            for c in rows[0].findall("m:c", ns):
                ref = "".join(ch for ch in c.attrib.get("r", "") if ch.isalpha())
                r1[ref] = get_val(c)
            for c in rows[1].findall("m:c", ns):
                ref = "".join(ch for ch in c.attrib.get("r", "") if ch.isalpha())
                r2[ref] = get_val(c)

            col_ym = {}
            for col, yr in r1.items():
                mo = r2.get(col)
                if yr and mo and str(yr).isdigit() and str(mo).isdigit():
                    y_int, m_int = int(yr), int(mo)
                    if y_int in (2024, 2025, 2026) and 1 <= m_int <= 12:
                        col_ym[(y_int, m_int)] = col

            out = {}
            for r in rows[2:]:
                cells = {}
                for c in r.findall("m:c", ns):
                    ref = "".join(ch for ch in c.attrib.get("r", "") if ch.isalpha())
                    cells[ref] = get_val(c)
                city = (cells.get("B") or "").strip().upper()
                c_kel = (cells.get("C") or "").strip()
                c_sub = (cells.get("D") or "").strip()
                c_kom = (cells.get("E") or "").strip()
                if not city or not c_kom or not c_kom.endswith("0000"):
                    continue
                if c_kel == "00" and c_sub == "000":
                    code = "0"
                elif c_sub == "000":
                    code = c_kel.zfill(2)
                else:
                    code = c_sub.zfill(3)

                vals = {}
                for ym, col in col_ym.items():
                    raw = cells.get(col)
                    if raw not in (None, "", "#N/A", "#DIV/0!"):
                        try:
                            vals[ym] = round(float(raw), 2)
                        except ValueError:
                            vals[ym] = None
                out[(city, code)] = vals
            return out, sorted(col_ym.keys())

        yoy_map, yoy_yms = read_sheet_codes("yoy")
        mtm_map, mtm_yms = read_sheet_codes("mtm")
        ytd_map, _ = read_sheet_codes("ytd")
        ihk_map, _ = read_sheet_codes("IHK")
        return yoy_map, mtm_map, ytd_map, ihk_map, yoy_yms, mtm_yms


def main():
    if not os.path.exists(SRC_EXCEL):
        raise FileNotFoundError(f"Excel sumber tidak ditemukan: {SRC_EXCEL}")

    print("Membaca Kertas Kerja Excel FPKP BI (sheets: yoy, mtm, ytd, IHK)...")
    yoy_map, mtm_map, ytd_map, ihk_map, yoy_yms, mtm_yms = load_excel_sheets(SRC_EXCEL)

    latest_ym = max(yoy_yms)
    print(f"Periode terakhir terdeteksi di Excel: {latest_ym[0]}-{latest_ym[1]:02d}")

    # 1. Update bps_inflation_2024_2026.json
    with open(BPS_YOY_PATH, "r", encoding="utf-8") as f:
        bps_yoy = json.load(f)

    updated_headline = 0
    for ck, ex_city in CITY_TO_EXCEL.items():
        if ck not in bps_yoy:
            continue
        xvals = yoy_map.get((ex_city, "0"), {})
        for yr_str, yr_obj in bps_yoy[ck].get("data_tahunan", {}).items():
            yr = int(yr_str)
            for row in yr_obj.get("bulanan", []):
                mo = int(row["bulan_angka"])
                if (yr, mo) in xvals and xvals[(yr, mo)] is not None:
                    row["inflasi_yoy"] = xvals[(yr, mo)]
                    updated_headline += 1

    with open(BPS_YOY_PATH, "w", encoding="utf-8") as f:
        json.dump(bps_yoy, f, indent=2, ensure_ascii=False)
    print(f"[OK] {BPS_YOY_PATH} diperbarui ({updated_headline} sel bulan x wilayah).")

    # 2. Update bps_inflation_11_groups_2024_2026.json & bps_inflation_11_groups_mtm_2024_2026.json
    for label, path, xmap in [
        ("11 Kelompok YoY", BPS_11_YOY_PATH, yoy_map),
        ("11 Kelompok MtM", BPS_11_MTM_PATH, mtm_map),
    ]:
        with open(path, "r", encoding="utf-8") as f:
            obj = json.load(f)
        updated_cells = 0
        for ck, ex_city in CITY_TO_EXCEL.items():
            w = obj.get("wilayah", {}).get(ck)
            if not w:
                continue
            for yr_str, yr_obj in w.get("data_tahunan", {}).items():
                yr = int(yr_str)
                for k_id, k_obj in yr_obj.get("komoditas", {}).items():
                    lbl = k_obj.get("label", "")
                    m = re.match(r"^(\d+)\.", lbl.strip())
                    if not m:
                        continue
                    code = m.group(1)
                    xvals = xmap.get((ex_city, code), {})
                    for mo in range(1, 13):
                        if (yr, mo) in xvals and xvals[(yr, mo)] is not None:
                            k_obj["bulanan"][str(mo)] = xvals[(yr, mo)]
                            updated_cells += 1
        with open(path, "w", encoding="utf-8") as f:
            json.dump(obj, f, indent=2, ensure_ascii=False)
        print(f"[OK] {label} ({path}) diperbarui ({updated_cells} sel).")

    # Ringkasan posisi terbaru
    print(f"\n=== RINGKASAN INFLASI RESMI PERIODE {latest_ym[0]}-{latest_ym[1]:02d} ===")
    for ck, ex_city in CITY_TO_EXCEL.items():
        yoy_v = yoy_map.get((ex_city, "0"), {}).get(latest_ym)
        mtm_v = mtm_map.get((ex_city, "0"), {}).get(latest_ym)
        ytd_v = ytd_map.get((ex_city, "0"), {}).get(latest_ym)
        ihk_v = ihk_map.get((ex_city, "0"), {}).get(latest_ym)
        print(f"  {ex_city:<8} | YoY: {yoy_v:+.2f}% | MtM: {mtm_v:+.2f}% | YtD: {ytd_v:+.2f}% | IHK: {ihk_v}")


if __name__ == "__main__":
    main()
