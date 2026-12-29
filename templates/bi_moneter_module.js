    // =========================================================================
    // MODUL SUB-MENU LAINNYA 3: PERKEMBANGAN INDIKATOR MONETER (BANK INDONESIA)
    // Standardized to match the Harga Komoditas sparkline card layout
    // =========================================================================
    let moneterBiRateYear = "all";
    let moneterInflasiYear = "all";
    let moneterJisdorRange = "all"; // "1m" | "3m" | "6m" | "1y" | "all"
    let moneterJisdorActiveSeries = [];

    function fmtMoneterIdNum(v, decimals = 2) {
      if (v === null || v === undefined || Number.isNaN(Number(v))) return "-";
      return Number(v).toLocaleString("id-ID", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      });
    }

    function fmtMoneterPct(v, showSign = false) {
      if (v === null || v === undefined || Number.isNaN(Number(v))) return "-";
      const n = Number(v);
      const sign = showSign && n > 0 ? "+" : "";
      return `${sign}${fmtMoneterIdNum(n, 2)}%`;
    }

    function fmtMoneterRp(v, decimals = 0, showSign = false) {
      if (v === null || v === undefined || Number.isNaN(Number(v))) return "-";
      const n = Number(v);
      const absStr = fmtMoneterIdNum(Math.abs(n), decimals);
      if (n < 0) return `-Rp ${absStr}`;
      if (showSign && n > 0) return `+Rp ${absStr}`;
      return `Rp ${absStr}`;
    }

    function moneterTrendPalette(diff) {
      if (diff > 0.0001) {
        return { stroke: "#ef4444", textCls: "text-red-600", pillCls: "bg-red-100 text-red-700", arrow: "↗" };
      }
      if (diff < -0.0001) {
        return { stroke: "#059669", textCls: "text-emerald-600", pillCls: "bg-emerald-100 text-emerald-700", arrow: "↘" };
      }
      return { stroke: "#64748b", textCls: "text-slate-900", pillCls: "bg-slate-100 text-slate-500", arrow: "▬" };
    }

    function applyMoneterArrowPill(el, pal) {
      if (!el) return;
      el.className = `inline-flex items-center justify-center w-8 h-8 rounded-full ${pal.pillCls} text-sm font-bold shrink-0`;
      el.textContent = pal.arrow;
    }

    function updateMoneterFilterButtons(prefix, activeVal) {
      if (prefix === "Jisdor") {
        const sel = document.getElementById("moneterJisdorRangeSelect");
        if (sel && sel.value !== String(activeVal)) {
          sel.value = String(activeVal);
        }
        return;
      }
      ["all", "2026", "2025", "2024"].forEach(v => {
        const btn = document.getElementById(`btnMoneter${prefix}_${v}`);
        if (!btn) return;
        if (String(v) === String(activeVal)) {
          btn.className = "px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#012b6a] text-white shadow-2xs transition cursor-pointer";
        } else {
          btn.className = "px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition cursor-pointer";
        }
      });
    }

    function setMoneterBiRateYear(yr) {
      moneterBiRateYear = String(yr);
      updateMoneterFilterButtons("BiRate", moneterBiRateYear);
      renderMoneterBiRateSection();
    }

    function setMoneterInflasiYear(yr) {
      moneterInflasiYear = String(yr);
      updateMoneterFilterButtons("Inflasi", moneterInflasiYear);
      renderMoneterInflasiSection();
    }

    function setMoneterJisdorRange(rng) {
      moneterJisdorRange = String(rng);
      updateMoneterFilterButtons("Jisdor", moneterJisdorRange);
      renderMoneterJisdorSection();
    }

    // Helper: pick evenly spaced X-axis tick indices (fallback for short ranges)
    function pickNonOverlappingIndices(count, maxTicks) {
      if (count <= 0) return [];
      if (count <= maxTicks) return Array.from({ length: count }, (_, i) => i);
      const idxs = [];
      for (let t = 0; t < maxTicks; t++) {
        idxs.push(Math.round((t / (maxTicks - 1)) * (count - 1)));
      }
      return [...new Set(idxs)];
    }

    // Helper: parse ISO 'YYYY-MM-DD' or 'YYYY-MM' into UTC ms for true calendar-time X-axis
    function parseMoneterUtcMs(ds) {
      const m = String(ds || "").match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
      if (!m) return 0;
      const y = Number(m[1]);
      const mo = Number(m[2]) - 1;
      const d = m[3] ? Number(m[3]) : 1;
      return Date.UTC(y, mo, d);
    }

    // Helper: build evenly spaced quarterly calendar ticks (1 Jan, 1 Apr, 1 Jul, 1 Okt)
    const MONETER_SHORT_BLN = ["", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    function buildQuarterlyCalendarTicks(minMs, maxMs, xOfMs, data, getDateStr) {
      const startDt = new Date(minMs);
      const endDt = new Date(maxMs);
      const startYear = startDt.getUTCFullYear();
      const endYear = endDt.getUTCFullYear();
      const ticks = [];
      for (let yr = startYear; yr <= endYear; yr++) {
        for (const mo of [1, 4, 7, 10]) {
          const tMs = Date.UTC(yr, mo - 1, 1);
          // Include ticks inside timeline (small 20-day slack on left so Jan 24 aligns even if first data point is Jan 17)
          if (tMs >= minMs - 20 * 86400000 && tMs <= maxMs + 5 * 86400000) {
            const x = xOfMs(Math.max(minMs, Math.min(maxMs, tMs)));
            ticks.push({ ms: tMs, x, label: `${MONETER_SHORT_BLN[mo]} ${String(yr).slice(2)}` });
          }
        }
      }
      if (ticks.length >= 2) return ticks;
      // Fallback for short ranges (e.g. JISDOR 1 Bln / 3 Bln)
      return pickNonOverlappingIndices(data.length, 5).map(idx => {
        const d = data[idx];
        const ms = parseMoneterUtcMs(getDateStr(d));
        return { ms, x: xOfMs(ms), label: d.short_label || String(getDateStr(d)) };
      });
    }

    function setMoneterHeaderReadout(prefix, valText, deltaNum, deltaText, dateText) {
      const pal = moneterTrendPalette(deltaNum);
      const elVal = document.getElementById(`moneterHeader${prefix}Val`);
      const elDelta = document.getElementById(`moneterHeader${prefix}Delta`);
      const elDate = document.getElementById(`moneterHeader${prefix}Date`);
      if (elVal) {
        elVal.textContent = valText;
        elVal.className = `text-lg sm:text-xl font-black tabular-nums ${pal.textCls}`;
      }
      if (elDelta) {
        elDelta.textContent = deltaText;
        elDelta.className = deltaNum > 0.0001
          ? "text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200/80 tabular-nums"
          : (deltaNum < -0.0001
            ? "text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 tabular-nums"
            : "text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 tabular-nums");
      }
      if (elDate) elDate.textContent = dateText;
    }

    function renderMoneterKpiCards() {
      if (typeof BI_MONETER_DATA === "undefined" || !BI_MONETER_DATA) return;

      // 1. BI-Rate header readout
      const brSeries = (BI_MONETER_DATA.bi_rate && BI_MONETER_DATA.bi_rate.series) || [];
      const brFirst = brSeries.length ? brSeries[0] : null;
      const brLatest = BI_MONETER_DATA.bi_rate && BI_MONETER_DATA.bi_rate.latest;
      if (brLatest) {
        const d = Number(brLatest.delta || 0);
        const rDiff = brFirst ? Number((brLatest.rate - brFirst.rate).toFixed(2)) : 0;
        const pal = moneterTrendPalette(rDiff);
        setMoneterHeaderReadout(
          "BiRate",
          fmtMoneterPct(brLatest.rate, false),
          d,
          Math.abs(d) < 0.001 ? "Tetap" : fmtMoneterPct(d, true),
          `RDG ${brLatest.short_label || brLatest.date}`
        );
        applyMoneterArrowPill(document.getElementById("moneterBiRateArrowPill"), pal);
      }

      // 2. Inflasi Nasional header readout
      const infSeries = (BI_MONETER_DATA.inflasi_nasional && BI_MONETER_DATA.inflasi_nasional.series) || [];
      const infFirst = infSeries.length ? infSeries[0] : null;
      const infLatest = BI_MONETER_DATA.inflasi_nasional && BI_MONETER_DATA.inflasi_nasional.latest;
      if (infLatest) {
        const d = Number(infLatest.delta || 0);
        const rDiff = infFirst ? Number((infLatest.yoy - infFirst.yoy).toFixed(2)) : 0;
        const pal = moneterTrendPalette(rDiff);
        setMoneterHeaderReadout(
          "Inflasi",
          fmtMoneterPct(infLatest.yoy, false),
          d,
          Math.abs(d) < 0.001 ? "Tetap" : fmtMoneterPct(d, true),
          infLatest.label || infLatest.ym
        );
        applyMoneterArrowPill(document.getElementById("moneterInflasiArrowPill"), pal);
      }

      // 3. JISDOR header readout
      const jsLatest = BI_MONETER_DATA.jisdor && BI_MONETER_DATA.jisdor.latest;
      if (jsLatest) {
        const d = Number(jsLatest.delta || 0);
        setMoneterHeaderReadout(
          "Jisdor",
          fmtMoneterRp(jsLatest.rate, 0, false),
          d,
          Math.abs(d) < 0.01 ? "Tetap" : fmtMoneterRp(d, 0, true),
          jsLatest.short_label || jsLatest.date
        );
      }
    }

    function renderMoneterBiRateSection() {
      const chartBox = document.getElementById("moneterBiRateChart");
      if (!chartBox || !BI_MONETER_DATA || !BI_MONETER_DATA.bi_rate) return;

      const allSeries = BI_MONETER_DATA.bi_rate.series || [];
      const data = moneterBiRateYear === "all"
        ? allSeries
        : allSeries.filter(r => String(r.year) === moneterBiRateYear);

      if (!data.length) {
        chartBox.innerHTML = `<div class="py-10 text-center text-xs text-slate-400">Data BI-Rate belum tersedia.</div>`;
        return;
      }

      const rDiff = data.length >= 2 ? Number((data[data.length - 1].rate - data[0].rate).toFixed(2)) : 0;
      const pal = moneterTrendPalette(rDiff);

      const W = 860, H = 220;
      const pad = { top: 26, right: 24, bottom: 28, left: 24 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      const vals = data.map(d => Number(d.rate));
      let minV = Math.min(...vals) - 0.35;
      let maxV = Math.max(...vals) + 0.35;
      if (maxV - minV < 1.2) {
        minV -= 0.4;
        maxV += 0.4;
      }
      const dataMs = data.map(d => parseMoneterUtcMs(d.date));
      const minMs = dataMs[0];
      const maxMs = dataMs[dataMs.length - 1];
      const spanMs = Math.max(1, maxMs - minMs);
      const xOfMs = (ms) => pad.left + (data.length === 1 ? plotW / 2 : ((ms - minMs) / spanMs) * plotW);
      const xOf = (i) => xOfMs(dataMs[i]);
      const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

      // 3 crisp horizontal grid lines (matches reference card)
      let gridSvg = "";
      [0, 0.5, 1].forEach(frac => {
        const gy = pad.top + frac * plotH;
        gridSvg += `<line x1="${pad.left}" y1="${gy.toFixed(1)}" x2="${W - pad.right}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-width="0.9" />`;
      });

      // Step path
      let lineD = "";
      let areaD = "";
      data.forEach((d, i) => {
        const x = xOf(i);
        const y = yOf(d.rate);
        if (i === 0) {
          lineD = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
          areaD = `M ${x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
        } else {
          const prevY = yOf(data[i - 1].rate);
          lineD += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
          areaD += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
        }
      });
      areaD += ` L ${xOf(data.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

      // Only draw hollow white-filled circle markers & non-overlapping labels on key points (first, rate changes, last)
      const keyPoints = [];
      data.forEach((d, i) => {
        const isFirst = i === 0;
        const isLast = i === data.length - 1;
        const changed = !isFirst && Math.abs(d.rate - data[i - 1].rate) >= 0.01;
        if (isFirst || isLast || changed) {
          keyPoints.push({ d, i, x: xOf(i), y: yOf(d.rate), isFirst, isLast, prevRate: isFirst ? d.rate : data[i - 1].rate });
        }
      });

      let ptsSvg = "";
      let lastLblX = -999;
      keyPoints.forEach((kp, kIdx) => {
        const r = kp.isLast ? 4.8 : 3.6;
        const nextKp = keyPoints[kIdx + 1];
        const tooCloseToLast = !kp.isLast && nextKp && nextKp.isLast && (nextKp.x - kp.x < 46);
        const canDrawLbl = (kp.isFirst || kp.isLast || ((kp.x - lastLblX >= 44) && !tooCloseToLast));
        const wentDown = !kp.isFirst && kp.d.rate < kp.prevRate;
        const lblY = wentDown ? Math.min(pad.top + plotH - 4, kp.y + 16) : Math.max(13, kp.y - 10);
        const anchor = kp.isFirst ? "start" : (kp.isLast ? "end" : "middle");
        ptsSvg += `
          <g>
            <title>${kp.d.label}: ${fmtMoneterPct(kp.d.rate)}</title>
            <circle cx="${kp.x.toFixed(1)}" cy="${kp.y.toFixed(1)}" r="${r}" fill="#ffffff" stroke="${pal.stroke}" stroke-width="2.3" />
            ${canDrawLbl ? `<text x="${kp.x.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="${anchor}" fill="${kp.isLast ? "#0f172a" : "#475569"}" font-size="${kp.isLast ? "10.5" : "9.5"}" font-weight="${kp.isLast ? "800" : "700"}">${fmtMoneterIdNum(kp.d.rate, 2)}%</text>` : ""}
          </g>
        `;
        if (canDrawLbl) lastLblX = kp.x;
      });

      // True calendar-time quarterly X-axis labels (Jan, Apr, Jul, Okt) — evenly spaced & centered
      let xAxisSvg = "";
      const qTicks = buildQuarterlyCalendarTicks(minMs, maxMs, xOfMs, data, d => d.date);
      qTicks.forEach((tk) => {
        xAxisSvg += `<text x="${tk.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#64748b" font-size="9" font-weight="600">${tk.label}</text>`;
      });

      chartBox.innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible select-none" role="img" aria-label="Grafik Perkembangan BI-Rate">
          <defs>
            <linearGradient id="monBiRateGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${pal.stroke}" stop-opacity="0.22" />
              <stop offset="100%" stop-color="${pal.stroke}" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          ${gridSvg}
          <path d="${areaD}" fill="url(#monBiRateGrad)" />
          <path d="${lineD}" fill="none" stroke="${pal.stroke}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />
          ${ptsSvg}
          ${xAxisSvg}
        </svg>
      `;
    }

    function renderMoneterInflasiSection() {
      const chartBox = document.getElementById("moneterInflasiChart");
      if (!chartBox || !BI_MONETER_DATA || !BI_MONETER_DATA.inflasi_nasional) return;

      const allSeries = BI_MONETER_DATA.inflasi_nasional.series || [];
      const data = moneterInflasiYear === "all"
        ? allSeries
        : allSeries.filter(r => String(r.year) === moneterInflasiYear);

      if (!data.length) {
        chartBox.innerHTML = `<div class="py-10 text-center text-xs text-slate-400">Data Inflasi Nasional belum tersedia.</div>`;
        return;
      }

      const rDiff = data.length >= 2 ? Number((data[data.length - 1].yoy - data[0].yoy).toFixed(2)) : 0;
      const pal = moneterTrendPalette(rDiff);

      const targetLow = Number(BI_MONETER_DATA.inflasi_nasional.target_low ?? 1.5);
      const targetHigh = Number(BI_MONETER_DATA.inflasi_nasional.target_high ?? 3.5);

      const W = 860, H = 220;
      const pad = { top: 26, right: 24, bottom: 28, left: 24 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      const vals = data.map(d => Number(d.yoy));
      const rawMin = Math.min(...vals, targetLow, 0);
      const rawMax = Math.max(...vals, targetHigh);
      const minV = rawMin - 0.5;
      const maxV = rawMax + 0.6;

      const dataMs = data.map(d => parseMoneterUtcMs(d.ym));
      const minMs = dataMs[0];
      const maxMs = dataMs[dataMs.length - 1];
      const spanMs = Math.max(1, maxMs - minMs);
      const xOfMs = (ms) => pad.left + (data.length === 1 ? plotW / 2 : ((ms - minMs) / spanMs) * plotW);
      const xOf = (i) => xOfMs(dataMs[i]);
      const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

      // Subtle green BI target corridor (label placed cleanly in bottom-right corner below data line!)
      const yTgtHigh = yOf(targetHigh);
      const yTgtLow = yOf(targetLow);
      const targetBandSvg = `
        <rect x="${pad.left}" y="${yTgtHigh.toFixed(1)}" width="${plotW}" height="${Math.max(0, yTgtLow - yTgtHigh).toFixed(1)}" fill="#10b981" fill-opacity="0.08" />
        <line x1="${pad.left}" y1="${yTgtHigh.toFixed(1)}" x2="${W - pad.right}" y2="${yTgtHigh.toFixed(1)}" stroke="#059669" stroke-dasharray="4 3" stroke-width="0.9" stroke-opacity="0.5" />
        <line x1="${pad.left}" y1="${yTgtLow.toFixed(1)}" x2="${W - pad.right}" y2="${yTgtLow.toFixed(1)}" stroke="#059669" stroke-dasharray="4 3" stroke-width="0.9" stroke-opacity="0.5" />
        <text x="${W - pad.right - 2}" y="${(yTgtLow + 12).toFixed(1)}" text-anchor="end" fill="#047857" font-size="8.5" font-weight="700">Sasaran BI 1,5%–3,5%</text>
      `;

      // 3 crisp horizontal grid lines
      let gridSvg = "";
      [0, 0.5, 1].forEach(frac => {
        const gy = pad.top + frac * plotH;
        gridSvg += `<line x1="${pad.left}" y1="${gy.toFixed(1)}" x2="${W - pad.right}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-width="0.9" />`;
      });

      // Line + area path
      const coords = data.map((d, i) => [xOf(i), yOf(d.yoy)]);
      const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`).join(" ");
      const baseBottomY = pad.top + plotH;
      const areaD = `${lineD} L ${coords[coords.length - 1][0].toFixed(1)} ${baseBottomY.toFixed(1)} L ${coords[0][0].toFixed(1)} ${baseBottomY.toFixed(1)} Z`;

      // Find global min/max indices
      let minIdx = 0, maxIdx = 0;
      vals.forEach((v, i) => {
        if (v < vals[minIdx]) minIdx = i;
        if (v > vals[maxIdx]) maxIdx = i;
      });

      // Only label first, min, max, last — guaranteed zero collisions & crystal clear!
      const labelSet = new Set([0, minIdx, maxIdx, data.length - 1]);
      let ptsSvg = "";
      data.forEach((d, i) => {
        const [x, y] = coords[i];
        const isLast = i === data.length - 1;
        const isKey = labelSet.has(i);
        const isMin = i === minIdx;
        const lblY = (isMin && !isLast) ? Math.min(H - 22, y + 14) : Math.max(13, y - 10);
        const anchor = i === 0 ? "start" : (isLast ? "end" : "middle");
        if (isKey) {
          ptsSvg += `
            <g>
              <title>${d.label}: ${fmtMoneterPct(d.yoy)} YoY</title>
              <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isLast ? 4.8 : 3.6}" fill="#ffffff" stroke="${pal.stroke}" stroke-width="2.3" />
              <text x="${x.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="${anchor}" fill="${isLast ? "#0f172a" : "#475569"}" font-size="${isLast ? "10.5" : "9.5"}" font-weight="${isLast ? "800" : "700"}">${fmtMoneterIdNum(d.yoy, 2)}%</text>
            </g>
          `;
        } else {
          ptsSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.1" fill="#ffffff" stroke="${pal.stroke}" stroke-width="1.3"><title>${d.label}: ${fmtMoneterPct(d.yoy)} YoY</title></circle>`;
        }
      });

      // True calendar-time quarterly X-axis labels (Jan, Apr, Jul, Okt) — evenly spaced & centered
      let xAxisSvg = "";
      const qTicks = buildQuarterlyCalendarTicks(minMs, maxMs, xOfMs, data, d => d.ym);
      qTicks.forEach((tk) => {
        xAxisSvg += `<text x="${tk.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#64748b" font-size="9" font-weight="600">${tk.label}</text>`;
      });

      chartBox.innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible select-none" role="img" aria-label="Grafik Inflasi Nasional YoY">
          <defs>
            <linearGradient id="monInflasiGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${pal.stroke}" stop-opacity="0.22" />
              <stop offset="100%" stop-color="${pal.stroke}" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          ${gridSvg}
          ${targetBandSvg}
          <path d="${areaD}" fill="url(#monInflasiGrad)" />
          <path d="${lineD}" fill="none" stroke="${pal.stroke}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />
          ${ptsSvg}
          ${xAxisSvg}
        </svg>
      `;
    }

    function filterJisdorSeries(allSeries, rng) {
      if (!allSeries.length || rng === "all") return allSeries;
      const lastDateStr = allSeries[allSeries.length - 1].date;
      const parts = lastDateStr.split("-").map(Number);
      const endDt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
      const startDt = new Date(endDt.getTime());
      if (rng === "1m") startDt.setUTCMonth(startDt.getUTCMonth() - 1);
      else if (rng === "3m") startDt.setUTCMonth(startDt.getUTCMonth() - 3);
      else if (rng === "6m") startDt.setUTCMonth(startDt.getUTCMonth() - 6);
      else if (rng === "1y") startDt.setUTCFullYear(startDt.getUTCFullYear() - 1);
      const minIso = startDt.toISOString().slice(0, 10);
      const filtered = allSeries.filter(r => r.date >= minIso);
      return filtered.length >= 2 ? filtered : allSeries.slice(-20);
    }

    function handleJisdorSvgHover(evt) {
      const svg = evt.currentTarget;
      const data = moneterJisdorActiveSeries;
      if (!svg || !data || !data.length) return;
      const rect = svg.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;

      const dataMs = data.map(d => parseMoneterUtcMs(d.date));
      const minMs = dataMs[0];
      const maxMs = dataMs[dataMs.length - 1];
      const spanMs = Math.max(1, maxMs - minMs);
      const W = 860, H = 220, padLeft = 24, padRight = 24, padTop = 26, padBottom = 28;
      const plotW = W - padLeft - padRight;
      const relX = ((evt.clientX - rect.left) / rect.width) * W;
      const clamped = Math.max(padLeft, Math.min(W - padRight, relX));
      const targetMs = minMs + (plotW > 0 ? ((clamped - padLeft) / plotW) * spanMs : 0);
      let idx = 0, bestDiff = Infinity;
      for (let i = 0; i < dataMs.length; i++) {
        const df = Math.abs(dataMs[i] - targetMs);
        if (df < bestDiff) { bestDiff = df; idx = i; }
      }
      const row = data[idx];

      const vals = data.map(d => Number(d.rate));
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const padV = Math.max(50, (maxV - minV) * 0.14);
      const yMin = Math.floor((minV - padV) / 50) * 50;
      const yMax = Math.ceil((maxV + padV) / 50) * 50;
      const cx = padLeft + (data.length === 1 ? plotW / 2 : ((dataMs[idx] - minMs) / spanMs) * plotW);
      const cy = padTop + ((yMax - row.rate) / (yMax - yMin)) * (H - padTop - padBottom);

      const lineEl = document.getElementById("jisdorHoverLine");
      const dotEl = document.getElementById("jisdorHoverDot");
      const tipEl = document.getElementById("jisdorHoverTip");
      if (lineEl) {
        lineEl.setAttribute("x1", cx.toFixed(1));
        lineEl.setAttribute("x2", cx.toFixed(1));
        lineEl.style.opacity = "1";
      }
      if (dotEl) {
        dotEl.setAttribute("cx", cx.toFixed(1));
        dotEl.setAttribute("cy", cy.toFixed(1));
        dotEl.style.opacity = "1";
      }
      if (tipEl) {
        tipEl.textContent = `${row.short_label}: ${fmtMoneterRp(row.rate, 0)}`;
        tipEl.style.opacity = "1";
      }
    }

    function clearJisdorSvgHover() {
      const lineEl = document.getElementById("jisdorHoverLine");
      const dotEl = document.getElementById("jisdorHoverDot");
      const tipEl = document.getElementById("jisdorHoverTip");
      if (lineEl) lineEl.style.opacity = "0";
      if (dotEl) dotEl.style.opacity = "0";
      if (tipEl) tipEl.style.opacity = "0";
    }

    function renderMoneterJisdorSection() {
      const chartBox = document.getElementById("moneterJisdorChart");
      const statsBox = document.getElementById("moneterJisdorStats");
      if (!chartBox || !BI_MONETER_DATA || !BI_MONETER_DATA.jisdor) return;

      const allSeries = BI_MONETER_DATA.jisdor.series || [];
      const data = filterJisdorSeries(allSeries, moneterJisdorRange);
      moneterJisdorActiveSeries = data;

      if (!data.length) {
        chartBox.innerHTML = `<div class="py-10 text-center text-xs text-slate-400">Data JISDOR belum tersedia.</div>`;
        return;
      }

      const vals = data.map(d => Number(d.rate));
      let minIdx = 0, maxIdx = 0;
      vals.forEach((v, i) => {
        if (v < vals[minIdx]) minIdx = i;
        if (v > vals[maxIdx]) maxIdx = i;
      });
      const minV = vals[minIdx];
      const maxV = vals[maxIdx];
      const firstRow = data[0];
      const lastRow = data[data.length - 1];
      const rangeDiff = lastRow.rate - firstRow.rate;
      const rangePct = firstRow.rate > 0 ? (rangeDiff / firstRow.rate) * 100 : 0;
      const pal = moneterTrendPalette(rangePct);

      const elStartLbl = document.getElementById("moneterJisdorStartLbl");
      const elStartVal = document.getElementById("moneterJisdorStartVal");
      const elRangePct = document.getElementById("moneterJisdorRangePct");
      const elVal = document.getElementById("moneterKpiJisdorVal");
      if (elStartLbl) elStartLbl.textContent = `Mulai (${firstRow.short_label}):`;
      if (elStartVal) elStartVal.textContent = fmtMoneterRp(firstRow.rate, 0);
      if (elRangePct) {
        elRangePct.className = `font-black tabular-nums ${pal.textCls}`;
        elRangePct.textContent = fmtMoneterPct(rangePct, true);
      }
      if (elVal) {
        elVal.className = `text-2xl sm:text-3xl font-black tracking-tight tabular-nums ${pal.textCls}`;
      }
      applyMoneterArrowPill(document.getElementById("moneterJisdorArrowPill"), pal);
      if (statsBox) {
        statsBox.innerHTML = `Tertinggi ${Math.round(maxV).toLocaleString("id-ID")} | Terendah ${Math.round(minV).toLocaleString("id-ID")}`;
      }

      const W = 860, H = 220;
      const pad = { top: 26, right: 24, bottom: 28, left: 24 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      const padV = Math.max(50, (maxV - minV) * 0.14);
      const yMin = Math.floor((minV - padV) / 50) * 50;
      const yMax = Math.ceil((maxV + padV) / 50) * 50;

      const dataMs = data.map(d => parseMoneterUtcMs(d.date));
      const minMs = dataMs[0];
      const maxMs = dataMs[dataMs.length - 1];
      const spanMs = Math.max(1, maxMs - minMs);
      const xOfMs = (ms) => pad.left + (data.length === 1 ? plotW / 2 : ((ms - minMs) / spanMs) * plotW);
      const xOf = (i) => xOfMs(dataMs[i]);
      const yOf = (v) => pad.top + ((yMax - v) / (yMax - yMin)) * plotH;

      // 3 crisp horizontal grid lines (no Y-axis Rupiah numbers)
      let gridSvg = "";
      [0, 0.5, 1].forEach(frac => {
        const gy = pad.top + frac * plotH;
        gridSvg += `<line x1="${pad.left}" y1="${gy.toFixed(1)}" x2="${W - pad.right}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-width="0.9" />`;
      });

      const lineD = data.map((d, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yOf(d.rate).toFixed(1)}`).join(" ");
      const areaD = `${lineD} L ${xOf(data.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${xOf(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

      const xMaxPt = xOf(maxIdx), yMaxPt = yOf(maxV);
      const xMinPt = xOf(minIdx), yMinPt = yOf(minV);
      const xLastPt = xOf(data.length - 1), yLastPt = yOf(lastRow.rate);

      const markersSvg = `
        <circle cx="${xMaxPt.toFixed(1)}" cy="${yMaxPt.toFixed(1)}" r="3.4" fill="#ffffff" stroke="${pal.stroke}" stroke-width="2" />
        <text x="${xMaxPt.toFixed(1)}" y="${Math.max(12, yMaxPt - 8).toFixed(1)}" text-anchor="${maxIdx > data.length * 0.8 ? "end" : (maxIdx < data.length * 0.2 ? "start" : "middle")}" fill="#475569" font-size="9" font-weight="700">High ${Math.round(maxV).toLocaleString("id-ID")}</text>
        <circle cx="${xMinPt.toFixed(1)}" cy="${yMinPt.toFixed(1)}" r="3.4" fill="#ffffff" stroke="#059669" stroke-width="2" />
        <text x="${xMinPt.toFixed(1)}" y="${Math.min(pad.top + plotH + 1, yMinPt + 13).toFixed(1)}" text-anchor="${minIdx > data.length * 0.8 ? "end" : (minIdx < data.length * 0.2 ? "start" : "middle")}" fill="#047857" font-size="9" font-weight="700">Low ${Math.round(minV).toLocaleString("id-ID")}</text>
        <circle cx="${xLastPt.toFixed(1)}" cy="${yLastPt.toFixed(1)}" r="4.8" fill="#ffffff" stroke="${pal.stroke}" stroke-width="2.4" />
      `;

      // True calendar-time quarterly X-axis labels (Jan, Apr, Jul, Okt) — evenly spaced & centered
      let xAxisSvg = "";
      const qTicks = buildQuarterlyCalendarTicks(minMs, maxMs, xOfMs, data, d => d.date);
      qTicks.forEach((tk, pos) => {
        const anchor = qTicks.length < 6 && pos === 0 ? "start" : (qTicks.length < 6 && pos === qTicks.length - 1 ? "end" : "middle");
        xAxisSvg += `<text x="${tk.x.toFixed(1)}" y="${H - 8}" text-anchor="${anchor}" fill="#64748b" font-size="9" font-weight="600">${tk.label}</text>`;
      });

      chartBox.innerHTML = `
        <div class="relative">
          <div id="jisdorHoverTip" class="pointer-events-none absolute top-0 left-6 px-2 py-0.5 rounded-md bg-slate-900/90 text-white text-[10px] font-bold transition-opacity duration-75" style="opacity:0"></div>
          <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible cursor-crosshair select-none" role="img" aria-label="Grafik Kurs JISDOR USD/IDR" onmousemove="handleJisdorSvgHover(event)" onmouseleave="clearJisdorSvgHover()">
            <defs>
              <linearGradient id="monJisdorGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${pal.stroke}" stop-opacity="0.22" />
                <stop offset="100%" stop-color="${pal.stroke}" stop-opacity="0.01" />
              </linearGradient>
            </defs>
            ${gridSvg}
            <path d="${areaD}" fill="url(#monJisdorGrad)" />
            <path d="${lineD}" fill="none" stroke="${pal.stroke}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />
            ${markersSvg}
            <line id="jisdorHoverLine" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}" stroke="#64748b" stroke-width="1" stroke-dasharray="3 3" style="opacity:0;pointer-events:none" />
            <circle id="jisdorHoverDot" cx="0" cy="0" r="4.6" fill="#ffffff" stroke="${pal.stroke}" stroke-width="2.2" style="opacity:0;pointer-events:none" />
            ${xAxisSvg}
          </svg>
        </div>
      `;
    }

    function renderMoneterPdbNasionalSection() {
      const chartBox = document.getElementById("moneterPdbChart");
      if (!chartBox || typeof BPS_PDB_NASIONAL_DATA === "undefined" || !BPS_PDB_NASIONAL_DATA) return;
      const data = Array.isArray(BPS_PDB_NASIONAL_DATA.series) ? BPS_PDB_NASIONAL_DATA.series : [];
      if (!data.length) {
        chartBox.innerHTML = `<div class="py-10 text-center text-xs text-slate-400">Data PDB Nasional belum tersedia.</div>`;
        return;
      }

      const latest = data[data.length - 1];
      const d = Number(latest.delta || 0);
      // Untuk pertumbuhan ekonomi: percepatan (+) hijau, perlambatan (-) merah
      const elVal = document.getElementById("moneterHeaderPdbVal");
      const elDelta = document.getElementById("moneterHeaderPdbDelta");
      const elDate = document.getElementById("moneterHeaderPdbDate");
      const elPill = document.getElementById("moneterPdbArrowPill");
      if (elVal) {
        elVal.textContent = fmtMoneterPct(latest.yoy, true);
        elVal.className = "text-lg sm:text-xl font-black text-[#012b6a] tabular-nums";
      }
      if (elDelta) {
        elDelta.textContent = Math.abs(d) < 0.001 ? "Tetap" : fmtMoneterPct(d, true);
        elDelta.className = d > 0.001
          ? "text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 tabular-nums"
          : (d < -0.001
            ? "text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200/80 tabular-nums"
            : "text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 tabular-nums");
      }
      if (elDate) elDate.textContent = latest.label || latest.key;
      if (elPill) {
        if (d > 0.001) {
          elPill.className = "inline-flex items-center justify-center w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 text-sm font-bold shrink-0";
          elPill.textContent = "↗";
        } else if (d < -0.001) {
          elPill.className = "inline-flex items-center justify-center w-8 h-8 rounded-full bg-red-100 text-red-700 text-sm font-bold shrink-0";
          elPill.textContent = "↘";
        } else {
          elPill.className = "inline-flex items-center justify-center w-8 h-8 rounded-full bg-slate-100 text-slate-500 text-sm font-bold shrink-0";
          elPill.textContent = "▬";
        }
      }

      const W = 860, H = 220;
      const pad = { top: 28, right: 30, bottom: 30, left: 30 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      const vals = data.map(r => Number(r.yoy));
      let minV = Math.min(...vals) - 0.35;
      let maxV = Math.max(...vals) + 0.35;
      if (maxV - minV < 0.8) {
        minV -= 0.25;
        maxV += 0.25;
      }

      const xOf = (i) => pad.left + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
      const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

      // 3 crisp horizontal grid lines (no Y-axis % numbers)
      let gridSvg = "";
      [0, 0.5, 1].forEach(frac => {
        const gy = pad.top + frac * plotH;
        gridSvg += `<line x1="${pad.left}" y1="${gy.toFixed(1)}" x2="${W - pad.right}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-width="0.9" />`;
      });

      const coords = data.map((r, i) => [xOf(i), yOf(r.yoy)]);
      const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`).join(" ");
      const baseBottomY = pad.top + plotH;
      const areaD = `${lineD} L ${coords[coords.length - 1][0].toFixed(1)} ${baseBottomY.toFixed(1)} L ${coords[0][0].toFixed(1)} ${baseBottomY.toFixed(1)} Z`;

      let ptsSvg = "";
      let xAxisSvg = "";
      data.forEach((r, i) => {
        const [cx, cy] = coords[i];
        const isLast = i === data.length - 1;
        const isNeg = r.yoy < 0;
        const ptCol = isNeg ? "#e11d48" : "#012b6a";
        const lblY = isNeg ? Math.min(H - 32, cy + 20) : Math.max(18, cy - 13);
        const titleTxt = `${r.label}: ${fmtMoneterPct(r.yoy, true)} y-on-y` +
          (r.ctoc !== null && r.ctoc !== undefined ? ` | c-to-c ${fmtMoneterPct(r.ctoc, true)}` : "") +
          (r.qtoq !== null && r.qtoq !== undefined ? ` | q-to-q ${fmtMoneterPct(r.qtoq, true)}` : "");
        ptsSvg += `
          <g>
            <title>${titleTxt}</title>
            <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isLast ? 5.2 : 4.2}" fill="#ffffff" stroke="${ptCol}" stroke-width="${isLast ? 2.8 : 2.3}" />
            <text x="${cx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" font-size="${isLast ? "13.5" : "12.5"}" font-weight="800" fill="${ptCol}" paint-order="stroke" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round">${fmtMoneterIdNum(r.yoy, 2)}</text>
          </g>
        `;
        xAxisSvg += `<text x="${cx.toFixed(1)}" y="${H - 9}" text-anchor="middle" fill="#475569" font-size="11" font-weight="700">${r.short_label || r.key}</text>`;
      });

      chartBox.innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible select-none" role="img" aria-label="Grafik Pertumbuhan Ekonomi Nasional PDB">
          <defs>
            <linearGradient id="monPdbGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#0093dd" stop-opacity="0.22" />
              <stop offset="100%" stop-color="#012b6a" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          ${gridSvg}
          <path d="${areaD}" fill="url(#monPdbGrad)" />
          <path d="${lineD}" fill="none" stroke="#012b6a" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" />
          ${ptsSvg}
          ${xAxisSvg}
        </svg>
      `;
    }

    function renderIndikatorMoneterModule() {
      if (typeof BI_MONETER_DATA === "undefined" || !BI_MONETER_DATA) return;
      renderMoneterKpiCards();
      updateMoneterFilterButtons("BiRate", moneterBiRateYear);
      updateMoneterFilterButtons("Inflasi", moneterInflasiYear);
      updateMoneterFilterButtons("Jisdor", moneterJisdorRange);
      renderMoneterBiRateSection();
      renderMoneterInflasiSection();
      renderMoneterJisdorSection();
      renderMoneterPdbNasionalSection();
    }
