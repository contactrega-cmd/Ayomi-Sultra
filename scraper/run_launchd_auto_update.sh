#!/bin/bash
set -euo pipefail

REPO_DIR="/Users/regaprasetyo/.gemini/antigravity/scratch/ews-inflasi-dashboard"
LOG_DIR="${REPO_DIR}/logs"
LOG_FILE="${LOG_DIR}/launchd_auto_update.log"
LOCK_DIR="/tmp/ayomi_sultra_launchd.lock"

export TZ="Asia/Makassar"
export PYTHONUNBUFFERED="1"
export PATH="/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin"

mkdir -p "${LOG_DIR}"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S WITA')] $*" | tee -a "${LOG_FILE}"
}

if ! mkdir "${LOCK_DIR}" 2>/dev/null; then
  log "SKIP: Proses auto-update sebelumnya masih berjalan (${LOCK_DIR})."
  exit 0
fi
trap 'rmdir "${LOCK_DIR}" 2>/dev/null || true' EXIT

cd "${REPO_DIR}"
log "===== MULAI AUTO-UPDATE LOKAL MAC (AYOMI SULTRA) ====="

# 1. Tarik perubahan terbaru dari GitHub terlebih dahulu agar tetap sinkron
if ! git pull --rebase --autostash origin main >> "${LOG_FILE}" 2>&1; then
  log "WARN: git pull --rebase awal gagal, melanjutkan dengan kondisi lokal."
  git rebase --abort >> "${LOG_FILE}" 2>&1 || true
fi

# 2. Tarik Indikator Moneter Bank Indonesia (terpisah dari pipeline pangan, tetap dikompilasi ke index.html)
if ! /usr/bin/python3 scraper/scrape_bi_moneter.py --incremental >> "${LOG_FILE}" 2>&1; then
  log "WARN: Indikator Moneter BI gagal diperbarui; melanjutkan pipeline pangan."
fi

# 3. Jalankan pipeline pangan penuh (PIHPS BI, SP2KP Kemendag, ALPS, & build index.html)
if ! /usr/bin/python3 scraper/run_daily_pihps_sp2kp_pipeline.py >> "${LOG_FILE}" 2>&1; then
  log "ERROR: Pipeline pangan gagal dijalankan."
  exit 1
fi

DATA_FILES=(
  data/pihps_sultra_all.json
  data/pihps_daily_lookup.json
  data/pihps_daily_cities_2024_2026.json
  data/bi_daily_jul_oct_2026.json
  data/bi_daily_2024_2026.json
  data/bi_pihps_weekly.json
  data/daily_realization_tracking.json
  data/sp2kp_daily_sultra.json
  data/ews_alps_matrix.json
  data/alps_17_kabkota.json
  data/bi_moneter_2024_2026.json
  index.html
)

if git diff --quiet -- "${DATA_FILES[@]}"; then
  log "INFO: Tidak ada perubahan pada dataset maupun index.html."
  exit 0
fi

SUMMARY=$(/usr/bin/python3 -c '
import json
p = json.load(open("data/pihps_sultra_all.json")).get("metadata", {}).get("tanggal_terkini_bi", "-")
s = json.load(open("data/sp2kp_daily_sultra.json")).get("metadata", {}).get("tanggal_terkini_id", "-")
j = json.load(open("data/bi_moneter_2024_2026.json")).get("jisdor", {}).get("latest", {})
jt = j.get("short_label", "-")
jr = int(round(float(j.get("rate", 0)))) if j.get("rate") else 0
jr_str = f"{jr:,}".replace(",", ".")
print(f"PIHPS {p}, SP2KP {s}, JISDOR {jt} (Rp {jr_str})")
')

git add "${DATA_FILES[@]}"
if git diff --cached --quiet; then
  log "INFO: Tidak ada perubahan yang di-stage."
  exit 0
fi

git commit -m "chore(data): auto-update lokal Mac - ${SUMMARY}" >> "${LOG_FILE}" 2>&1

# Sinkronkan jika ada commit remote baru selama pipeline berjalan
if ! git pull --rebase origin main >> "${LOG_FILE}" 2>&1; then
  log "WARN: Konflik saat rebase dengan origin/main, membatalkan rebase dan skip push."
  git rebase --abort >> "${LOG_FILE}" 2>&1 || true
  exit 1
fi

if git push origin main >> "${LOG_FILE}" 2>&1; then
  log "SUKSES: Ter-push ke origin/main -> ${SUMMARY}"
else
  log "ERROR: git push gagal (cek koneksi internet atau masa berlaku token GitHub)."
  exit 1
fi

log "===== SELESAI AUTO-UPDATE LOKAL MAC ====="
