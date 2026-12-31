#!/bin/bash
set -euo pipefail

REPO_DIR="/Users/regaprasetyo/.gemini/antigravity/scratch/ews-inflasi-dashboard"
LOG_DIR="${REPO_DIR}/logs"
LOG_FILE="${LOG_DIR}/launchd_auto_update.log"
STAMP_FILE="${LOG_DIR}/.last_slot_done"
LOCK_DIR="/tmp/ayomi_sultra_launchd.lock"

export TZ="Asia/Makassar"
export PYTHONUNBUFFERED="1"
export PATH="/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin"

mkdir -p "${LOG_DIR}"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S WITA')] $*" | tee -a "${LOG_FILE}"
}

FORCE_RUN=0
if [ "${1:-}" = "--force" ]; then
  FORCE_RUN=1
fi

# Hitung slot jadwal terakhir yang sudah tercapai hari ini (09, 13, 17, 21 WITA)
CUR_DATE="$(date '+%Y-%m-%d')"
CUR_HOUR="$((10#$(date '+%H')))"
TARGET_SLOT=""
if [ "${CUR_HOUR}" -ge 21 ]; then
  TARGET_SLOT="${CUR_DATE}-21"
elif [ "${CUR_HOUR}" -ge 17 ]; then
  TARGET_SLOT="${CUR_DATE}-17"
elif [ "${CUR_HOUR}" -ge 13 ]; then
  TARGET_SLOT="${CUR_DATE}-13"
elif [ "${CUR_HOUR}" -ge 9 ]; then
  TARGET_SLOT="${CUR_DATE}-09"
fi

if [ "${FORCE_RUN}" -eq 0 ]; then
  if [ -z "${TARGET_SLOT}" ]; then
    exit 0
  fi
  if [ -f "${STAMP_FILE}" ] && [ "$(cat "${STAMP_FILE}")" = "${TARGET_SLOT}" ]; then
    exit 0
  fi
fi

if ! mkdir "${LOCK_DIR}" 2>/dev/null; then
  log "SKIP: Proses auto-update sebelumnya masih berjalan (${LOCK_DIR})."
  exit 0
fi
trap 'rmdir "${LOCK_DIR}" 2>/dev/null || true' EXIT

cd "${REPO_DIR}"
log "===== MULAI AUTO-UPDATE LOKAL MAC (slot=${TARGET_SLOT:-manual}) ====="

# 1. Tarik perubahan terbaru dari GitHub terlebih dahulu agar tetap sinkron
if ! git pull --rebase --autostash origin main >> "${LOG_FILE}" 2>&1; then
  log "WARN: git pull --rebase awal gagal, membatalkan rebase dan melanjutkan."
  git rebase --abort >> "${LOG_FILE}" 2>&1 || true
fi

# 2. Tarik Indikator Moneter Bank Indonesia (BI-Rate, Inflasi Nasional, JISDOR)
MONETER_OK=0
if /usr/bin/python3 scraper/scrape_bi_moneter.py --incremental >> "${LOG_FILE}" 2>&1; then
  MONETER_OK=1
else
  log "WARN: Indikator Moneter BI gagal diperbarui; melanjutkan pipeline pangan."
fi

# 3. Jalankan pipeline pangan penuh (PIHPS BI, SP2KP Kemendag, ALPS, & build index.html)
PANGAN_OK=0
if /usr/bin/python3 scraper/run_daily_pihps_sp2kp_pipeline.py >> "${LOG_FILE}" 2>&1; then
  PANGAN_OK=1
else
  log "ERROR: Pipeline pangan gagal dijalankan."
fi

if [ "${MONETER_OK}" -eq 0 ] && [ "${PANGAN_OK}" -eq 0 ]; then
  log "ERROR: Baik Indikator Moneter maupun Pipeline Pangan gagal."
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
  if [ -n "${TARGET_SLOT}" ] && [ "${MONETER_OK}" -eq 1 ] && [ "${PANGAN_OK}" -eq 1 ]; then
    echo "${TARGET_SLOT}" > "${STAMP_FILE}"
  fi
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

# 4. Sinkronkan & push ke origin/main (auto-resolve konflik file data/index.html dengan aman)
PUSH_OK=0
for attempt in 1 2 3; do
  if git pull --rebase origin main >> "${LOG_FILE}" 2>&1 && git push origin main >> "${LOG_FILE}" 2>&1; then
    PUSH_OK=1
    break
  fi
  log "WARN: Konflik/race saat rebase/push (percobaan ${attempt}/3), menyelesaikan otomatis..."
  CONFLICTS="$(git diff --name-only --diff-filter=U || true)"
  if [ -n "${CONFLICTS}" ]; then
    NON_INDEX=""
    for f in ${CONFLICTS}; do
      if [ "${f}" != "index.html" ]; then
        git checkout --theirs "${f}" >> "${LOG_FILE}" 2>&1 || true
        git add "${f}" >> "${LOG_FILE}" 2>&1 || true
        NON_INDEX="1"
      fi
    done
    # Selalu kompilasi ulang index.html agar menggabungkan berita remote + data lokal terbaru
    /usr/bin/python3 build_index_html.py >> "${LOG_FILE}" 2>&1 || true
    git add index.html >> "${LOG_FILE}" 2>&1 || true
    GIT_EDITOR=true git rebase --continue >> "${LOG_FILE}" 2>&1 || git rebase --abort >> "${LOG_FILE}" 2>&1 || true
  else
    git rebase --abort >> "${LOG_FILE}" 2>&1 || true
  fi
  sleep 2
done

if [ "${PUSH_OK}" -eq 1 ]; then
  log "SUKSES: Ter-push ke origin/main -> ${SUMMARY}"
  if [ -n "${TARGET_SLOT}" ] && [ "${MONETER_OK}" -eq 1 ] && [ "${PANGAN_OK}" -eq 1 ]; then
    echo "${TARGET_SLOT}" > "${STAMP_FILE}"
  fi
else
  log "ERROR: git push gagal setelah 3 percobaan (cek koneksi internet atau token GitHub)."
  exit 1
fi

log "===== SELESAI AUTO-UPDATE LOKAL MAC ====="
