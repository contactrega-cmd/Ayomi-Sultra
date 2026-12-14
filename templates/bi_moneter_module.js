    // =========================================================================
    // MODUL SUB-MENU LAINNYA 3: PERKEMBANGAN INDIKATOR MONETER (BANK INDONESIA)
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

    function updateMoneterFilterButtons(prefix, activeVal) {
      const vals = prefix === "Jisdor"
        ? ["1m", "3m", "6m", "1y", "all"]
        : ["all", "2026", "2025", "2024"];
      vals.forEach(v => {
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

    function renderMoneterKpiCards() {
      if (typeof BI_MONETER_DATA === "undefined" || !BI_MONETER_DATA) return;

      // 1. BI-Rate KPI
      const brLatest = BI_MONETER_DATA.bi_rate && BI_MONETER_DATA.bi_rate.latest;
      if (brLatest) {
        const elVal = document.getElementById("moneterKpiBiRateVal");
        const elDelta = document.getElementById("moneterKpiBiRateDelta");
        const elDate = document.getElementById("moneterKpiBiRateDate");
        if (elVal) elVal.textContent = fmtMoneterPct(brLatest.rate, false);
        if (elDelta) {
          const d = Number(brLatest.delta || 0);
          if (Math.abs(d) < 0.001) {
            elDelta.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200";
            elDelta.textContent = "Tetap (0,00%) vs RDG lalu";
          } else if (d > 0) {
            elDelta.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200";
            elDelta.textContent = `▲ ${fmtMoneterPct(d, true)} vs RDG lalu`;
          } else {
            elDelta.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200";
            elDelta.textContent = `▼ ${fmtMoneterPct(d, true)} vs RDG lalu`;
          }
        }
        if (elDate) elDate.textContent = `RDG ${brLatest.label || brLatest.date}`;
      }

      // 2. Inflasi Nasional KPI
      const infLatest = BI_MONETER_DATA.inflasi_nasional && BI_MONETER_DATA.inflasi_nasional.latest;
      if (infLatest) {
        const elVal = document.getElementById("moneterKpiInflasiVal");
        const elDelta = document.getElementById("moneterKpiInflasiDelta");
        const elDate = document.getElementById("moneterKpiInflasiDate");
        if (elVal) elVal.textContent = fmtMoneterPct(infLatest.yoy, false);
        if (elDelta) {
          const d = Number(infLatest.delta || 0);
          if (Math.abs(d) < 0.001) {
            elDelta.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200";
            elDelta.textContent = "Tetap (0,00%) vs bulan lalu";
          } else if (d > 0) {
            elDelta.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200";
            elDelta.textContent = `▲ ${fmtMoneterPct(d, true)} vs bulan lalu`;
          } else {
            elDelta.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200";
            elDelta.textContent = `▼ ${fmtMoneterPct(d, true)} vs bulan lalu`;
          }
        }
        if (elDate) elDate.textContent = `Periode ${infLatest.label || infLatest.ym}`;
      }

      // 3. JISDOR KPI
      const jsLatest = BI_MONETER_DATA.jisdor && BI_MONETER_DATA.jisdor.latest;
      if (jsLatest) {
        const elVal = document.getElementById("moneterKpiJisdorVal");
        const elDelta = document.getElementById("moneterKpiJisdorDelta");
        const elDate = document.getElementById("moneterKpiJisdorDate");
        if (elVal) elVal.textContent = fmtMoneterRp(jsLatest.rate, 0, false);
        if (elDelta) {
          const d = Number(jsLatest.delta || 0);
          const dp = Number(jsLatest.delta_pct || 0);
          if (Math.abs(d) < 0.01) {
            elDelta.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200";
            elDelta.textContent = "Tetap (Rp 0) harian";
          } else if (d > 0) {
            elDelta.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200";
            elDelta.textContent = `▲ ${fmtMoneterRp(d, 0, true)} (${fmtMoneterPct(dp, true)})`;
          } else {
            elDelta.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200";
            elDelta.textContent = `▼ ${fmtMoneterRp(d, 0, true)} (${fmtMoneterPct(dp, true)})`;
          }
        }
        if (elDate) elDate.textContent = `Tanggal ${jsLatest.label || jsLatest.date}`;
      }
    }

    function renderMoneterBiRateSection() {
      const chartBox = document.getElementById("moneterBiRateChart");
      const tableBox = document.getElementById("moneterBiRateTable");
      if (!chartBox || !tableBox || !BI_MONETER_DATA || !BI_MONETER_DATA.bi_rate) return;

      const allSeries = BI_MONETER_DATA.bi_rate.series || [];
      const data = moneterBiRateYear === "all"
        ? allSeries
        : allSeries.filter(r => String(r.year) === moneterBiRateYear);

      if (!data.length) {
        chartBox.innerHTML = `<div class="py-12 text-center text-xs text-slate-400">Data BI-Rate belum tersedia untuk periode ini.</div>`;
        tableBox.innerHTML = "";
        return;
      }

      const W = 720, H = 270;
      const pad = { top: 28, right: 24, bottom: 40, left: 46 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      const vals = data.map(d => Number(d.rate));
      let minV = Math.floor((Math.min(...vals) - 0.5) * 2) / 2;
      let maxV = Math.ceil((Math.max(...vals) + 0.5) * 2) / 2;
      if (maxV - minV < 1) {
        minV = Math.max(0, minV - 0.5);
        maxV = maxV + 0.5;
      }
      const xOf = (i) => pad.left + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
      const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

      // Grid lines
      let gridSvg = "";
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const gv = minV + (s / steps) * (maxV - minV);
        const gy = yOf(gv);
        gridSvg += `
          <line x1="${pad.left}" y1="${gy.toFixed(1)}" x2="${W - pad.right}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3" stroke-width="1" />
          <text x="${pad.left - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="10" font-weight="600">${fmtMoneterIdNum(gv, 2)}%</text>
        `;
      }

      // Step path (BI-Rate changes in discrete RDG steps)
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
      const lastX = xOf(data.length - 1);
      areaD += ` L ${lastX.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

      // Points & smart labels (show on change, first, last, or all when <= 12)
      let ptsSvg = "";
      let lastLabelX = -999;
      data.forEach((d, i) => {
        const x = xOf(i);
        const y = yOf(d.rate);
        const changed = i === 0 || i === data.length - 1 || Math.abs(d.rate - data[i - 1].rate) >= 0.01;
        const showLbl = data.length <= 12 || changed;
        const canDrawLbl = showLbl && (x - lastLabelX >= 36 || i === data.length - 1);
        const isLast = i === data.length - 1;
        const r = isLast ? 4.8 : (changed ? 3.6 : 2.3);
        const fill = isLast ? "#0093dd" : "#012b6a";
        ptsSvg += `
          <g>
            <title>${d.label}: ${fmtMoneterPct(d.rate)} (${d.delta === 0 ? "Tetap" : fmtMoneterPct(d.delta, true)})</title>
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}" stroke="#ffffff" stroke-width="1.5" />
            ${canDrawLbl ? `<text x="${x.toFixed(1)}" y="${(y - 9).toFixed(1)}" text-anchor="${isLast ? "end" : (i === 0 ? "start" : "middle")}" fill="${isLast ? "#012b6a" : "#334155"}" font-size="${isLast ? "10.5" : "9.5"}" font-weight="${isLast ? "800" : "700"}">${fmtMoneterIdNum(d.rate, 2)}%</text>` : ""}
          </g>
        `;
        if (canDrawLbl) lastLabelX = x;
      });

      // X-axis ticks
      let xAxisSvg = "";
      const tickStep = data.length <= 12 ? 2 : Math.max(1, Math.ceil(data.length / 8));
      data.forEach((d, i) => {
        if (i % tickStep === 0 || i === data.length - 1) {
          const x = xOf(i);
          const lbl = d.short_label ? d.short_label.replace(/^\d+\s+/, "") : d.date.slice(0, 7);
          const anchor = i === 0 ? "start" : (i === data.length - 1 ? "end" : "middle");
          xAxisSvg += `<text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="${anchor}" fill="#64748b" font-size="9.5" font-weight="600">${lbl}</text>`;
        }
      });

      chartBox.innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible" role="img" aria-label="Grafik Perkembangan BI-Rate">
          <defs>
            <linearGradient id="monBiRateGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#012b6a" stop-opacity="0.18" />
              <stop offset="100%" stop-color="#012b6a" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          ${gridSvg}
          <path d="${areaD}" fill="url(#monBiRateGrad)" />
          <path d="${lineD}" fill="none" stroke="#012b6a" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
          ${ptsSvg}
          ${xAxisSvg}
        </svg>
      `;

      // Table (newest first)
      const rowsDesc = [...data].reverse();
      tableBox.innerHTML = `
        <table class="w-full text-xs border-collapse">
          <thead class="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
            <tr class="text-[10.5px] uppercase tracking-wider text-slate-500">
              <th class="text-left py-2 px-2.5 font-extrabold">Tanggal RDG</th>
              <th class="text-right py-2 px-2.5 font-extrabold">BI-Rate</th>
              <th class="text-right py-2 px-2.5 font-extrabold">Ubah</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${rowsDesc.map((r, idx) => {
              const d = Number(r.delta || 0);
              const dCls = Math.abs(d) < 0.001
                ? "text-slate-400"
                : (d > 0 ? "text-amber-700 font-bold" : "text-emerald-700 font-bold");
              const dTxt = Math.abs(d) < 0.001 ? "Tetap" : fmtMoneterPct(d, true);
              return `
                <tr class="${idx === 0 ? "bg-blue-50/50" : "hover:bg-slate-50"}">
                  <td class="py-1.5 px-2.5 text-slate-700 font-semibold whitespace-nowrap">${r.label}</td>
                  <td class="py-1.5 px-2.5 text-right font-extrabold text-slate-900 whitespace-nowrap">${fmtMoneterPct(r.rate)}</td>
                  <td class="py-1.5 px-2.5 text-right whitespace-nowrap ${dCls}">${dTxt}</td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      `;
    }

    function renderMoneterInflasiSection() {
      const chartBox = document.getElementById("moneterInflasiChart");
      const tableBox = document.getElementById("moneterInflasiTable");
      if (!chartBox || !tableBox || !BI_MONETER_DATA || !BI_MONETER_DATA.inflasi_nasional) return;

      const allSeries = BI_MONETER_DATA.inflasi_nasional.series || [];
      const data = moneterInflasiYear === "all"
        ? allSeries
        : allSeries.filter(r => String(r.year) === moneterInflasiYear);

      if (!data.length) {
        chartBox.innerHTML = `<div class="py-12 text-center text-xs text-slate-400">Data Inflasi Nasional belum tersedia untuk periode ini.</div>`;
        tableBox.innerHTML = "";
        return;
      }

      const targetLow = Number(BI_MONETER_DATA.inflasi_nasional.target_low ?? 1.5);
      const targetHigh = Number(BI_MONETER_DATA.inflasi_nasional.target_high ?? 3.5);

      const W = 720, H = 270;
      const pad = { top: 28, right: 24, bottom: 40, left: 46 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      const vals = data.map(d => Number(d.yoy));
      const rawMin = Math.min(...vals, targetLow, 0);
      const rawMax = Math.max(...vals, targetHigh);
      let minV = Math.floor((rawMin - 0.5) * 2) / 2;
      let maxV = Math.ceil((rawMax + 0.5) * 2) / 2;
      if (maxV - minV < 1.5) maxV = minV + 1.5;

      const xOf = (i) => pad.left + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
      const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

      // Target corridor shading (1.5% - 3.5%)
      const yTgtHigh = yOf(targetHigh);
      const yTgtLow = yOf(targetLow);
      const targetBandSvg = `
        <rect x="${pad.left}" y="${yTgtHigh.toFixed(1)}" width="${plotW}" height="${Math.max(0, yTgtLow - yTgtHigh).toFixed(1)}" fill="#10b981" fill-opacity="0.09" />
        <line x1="${pad.left}" y1="${yTgtHigh.toFixed(1)}" x2="${W - pad.right}" y2="${yTgtHigh.toFixed(1)}" stroke="#059669" stroke-dasharray="4 3" stroke-width="1" stroke-opacity="0.55" />
        <line x1="${pad.left}" y1="${yTgtLow.toFixed(1)}" x2="${W - pad.right}" y2="${yTgtLow.toFixed(1)}" stroke="#059669" stroke-dasharray="4 3" stroke-width="1" stroke-opacity="0.55" />
        <text x="${W - pad.right - 4}" y="${(yTgtHigh + 12).toFixed(1)}" text-anchor="end" fill="#047857" font-size="9" font-weight="700">Sasaran BI 2,5 ± 1% (1,5%–3,5%)</text>
      `;

      // Grid lines
      let gridSvg = "";
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const gv = minV + (s / steps) * (maxV - minV);
        const gy = yOf(gv);
        gridSvg += `
          <line x1="${pad.left}" y1="${gy.toFixed(1)}" x2="${W - pad.right}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3" stroke-width="1" />
          <text x="${pad.left - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="10" font-weight="600">${fmtMoneterIdNum(gv, 1)}%</text>
        `;
      }

      // Line + area path
      const coords = data.map((d, i) => [xOf(i), yOf(d.yoy)]);
      const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`).join(" ");
      const baseZeroY = yOf(Math.max(minV, 0));
      const areaD = `${lineD} L ${coords[coords.length - 1][0].toFixed(1)} ${baseZeroY.toFixed(1)} L ${coords[0][0].toFixed(1)} ${baseZeroY.toFixed(1)} Z`;

      // Find global min/max indices so they always get labeled
      let minIdx = 0, maxIdx = 0;
      vals.forEach((v, i) => {
        if (v < vals[minIdx]) minIdx = i;
        if (v > vals[maxIdx]) maxIdx = i;
      });

      let ptsSvg = "";
      let lastLblX = -999;
      data.forEach((d, i) => {
        const [x, y] = coords[i];
        const isLast = i === data.length - 1;
        const isExtreme = i === minIdx || i === maxIdx;
        const showAll = data.length <= 12;
        const wantLbl = showAll || isLast || i === 0 || isExtreme || (i % 4 === 0);
        const canDrawLbl = wantLbl && (x - lastLblX >= 34 || isLast || isExtreme);
        const inTarget = d.yoy >= targetLow && d.yoy <= targetHigh;
        const dotColor = isLast ? "#012b6a" : (inTarget ? "#0093dd" : "#d97706");
        const r = isLast ? 4.8 : (isExtreme || showAll ? 3.5 : 2.5);
        const lblY = (i === minIdx && !isLast) ? (y + 15) : (y - 9);
        const anchor = isLast ? "end" : (i === 0 ? "start" : "middle");

        ptsSvg += `
          <g>
            <title>${d.label}: ${fmtMoneterPct(d.yoy)} YoY (${fmtMoneterPct(d.delta, true)} vs bln lalu)</title>
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${dotColor}" stroke="#ffffff" stroke-width="1.5" />
            ${canDrawLbl ? `<text x="${x.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="${anchor}" fill="${isLast ? "#012b6a" : "#334155"}" font-size="${isLast ? "10.5" : "9.5"}" font-weight="${isLast ? "800" : "700"}">${fmtMoneterIdNum(d.yoy, 2)}</text>` : ""}
          </g>
        `;
        if (canDrawLbl) lastLblX = x;
      });

      // X-axis ticks
      let xAxisSvg = "";
      const tickStep = data.length <= 12 ? 1 : Math.max(1, Math.ceil(data.length / 8));
      data.forEach((d, i) => {
        if (i % tickStep === 0 || i === data.length - 1) {
          const x = coords[i][0];
          const anchor = i === 0 ? "start" : (i === data.length - 1 ? "end" : "middle");
          xAxisSvg += `<text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="${anchor}" fill="#64748b" font-size="9.5" font-weight="600">${d.short_label || d.ym}</text>`;
        }
      });

      chartBox.innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible" role="img" aria-label="Grafik Inflasi Nasional YoY">
          <defs>
            <linearGradient id="monInflasiGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#0093dd" stop-opacity="0.20" />
              <stop offset="100%" stop-color="#0093dd" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          ${gridSvg}
          ${targetBandSvg}
          <path d="${areaD}" fill="url(#monInflasiGrad)" />
          <path d="${lineD}" fill="none" stroke="#0093dd" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />
          ${ptsSvg}
          ${xAxisSvg}
        </svg>
      `;

      // Table (newest first)
      const rowsDesc = [...data].reverse();
      tableBox.innerHTML = `
        <table class="w-full text-xs border-collapse">
          <thead class="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
            <tr class="text-[10.5px] uppercase tracking-wider text-slate-500">
              <th class="text-left py-2 px-2.5 font-extrabold">Periode</th>
              <th class="text-right py-2 px-2.5 font-extrabold">Inflasi YoY</th>
              <th class="text-right py-2 px-2.5 font-extrabold">Ubah</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${rowsDesc.map((r, idx) => {
              const d = Number(r.delta || 0);
              const dCls = Math.abs(d) < 0.001
                ? "text-slate-400"
                : (d > 0 ? "text-rose-600 font-bold" : "text-emerald-700 font-bold");
              const dTxt = Math.abs(d) < 0.001 ? "Tetap" : fmtMoneterPct(d, true);
              return `
                <tr class="${idx === 0 ? "bg-sky-50/60" : "hover:bg-slate-50"}">
                  <td class="py-1.5 px-2.5 text-slate-700 font-semibold whitespace-nowrap">${r.label}</td>
                  <td class="py-1.5 px-2.5 text-right font-extrabold text-slate-900 whitespace-nowrap">${fmtMoneterPct(r.yoy)}</td>
                  <td class="py-1.5 px-2.5 text-right whitespace-nowrap ${dCls}">${dTxt}</td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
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

      const W = 720, padLeft = 58, padRight = 24, padTop = 26, padBottom = 40, H = 280;
      const plotW = W - padLeft - padRight;
      const relX = ((evt.clientX - rect.left) / rect.width) * W;
      const clamped = Math.max(padLeft, Math.min(W - padRight, relX));
      const frac = plotW > 0 ? (clamped - padLeft) / plotW : 0;
      const idx = Math.max(0, Math.min(data.length - 1, Math.round(frac * (data.length - 1))));
      const row = data[idx];

      const vals = data.map(d => Number(d.rate));
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const padV = Math.max(50, (maxV - minV) * 0.12);
      const yMin = Math.floor((minV - padV) / 50) * 50;
      const yMax = Math.ceil((maxV + padV) / 50) * 50;
      const cx = padLeft + (data.length === 1 ? plotW / 2 : (idx / (data.length - 1)) * plotW);
      const cy = padTop + ((yMax - row.rate) / (yMax - yMin)) * (H - padTop - padBottom);

      const lineEl = document.getElementById("jisdorHoverLine");
      const dotEl = document.getElementById("jisdorHoverDot");
      const readoutEl = document.getElementById("moneterJisdorHoverReadout");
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
      if (readoutEl) {
        const dTxt = row.delta === 0 ? "Tetap" : `${fmtMoneterRp(row.delta, 0, true)} (${fmtMoneterPct(row.delta_pct, true)})`;
        readoutEl.innerHTML = `<span class="text-slate-500 font-semibold">${row.label}:</span> <strong class="text-[#012b6a]">${fmtMoneterRp(row.rate, 2)}</strong> <span class="text-[11px] text-slate-500">(${dTxt})</span>`;
      }
    }

    function clearJisdorSvgHover() {
      const lineEl = document.getElementById("jisdorHoverLine");
      const dotEl = document.getElementById("jisdorHoverDot");
      const readoutEl = document.getElementById("moneterJisdorHoverReadout");
      if (lineEl) lineEl.style.opacity = "0";
      if (dotEl) dotEl.style.opacity = "0";
      if (readoutEl && moneterJisdorActiveSeries.length) {
        const last = moneterJisdorActiveSeries[moneterJisdorActiveSeries.length - 1];
        readoutEl.innerHTML = `<span class="text-slate-500 font-semibold">Terkini (${last.label}):</span> <strong class="text-[#012b6a]">${fmtMoneterRp(last.rate, 2)}</strong>`;
      }
    }

    function renderMoneterJisdorSection() {
      const chartBox = document.getElementById("moneterJisdorChart");
      const tableBox = document.getElementById("moneterJisdorTable");
      const statsBox = document.getElementById("moneterJisdorStats");
      if (!chartBox || !tableBox || !BI_MONETER_DATA || !BI_MONETER_DATA.jisdor) return;

      const allSeries = BI_MONETER_DATA.jisdor.series || [];
      const data = filterJisdorSeries(allSeries, moneterJisdorRange);
      moneterJisdorActiveSeries = data;

      if (!data.length) {
        chartBox.innerHTML = `<div class="py-12 text-center text-xs text-slate-400">Data JISDOR belum tersedia.</div>`;
        tableBox.innerHTML = "";
        return;
      }

      const vals = data.map(d => Number(d.rate));
      let minIdx = 0, maxIdx = 0, sumV = 0;
      vals.forEach((v, i) => {
        sumV += v;
        if (v < vals[minIdx]) minIdx = i;
        if (v > vals[maxIdx]) maxIdx = i;
      });
      const minV = vals[minIdx];
      const maxV = vals[maxIdx];
      const avgV = sumV / vals.length;
      const firstRow = data[0];
      const lastRow = data[data.length - 1];
      const rangeDiff = lastRow.rate - firstRow.rate;
      const rangePct = firstRow.rate > 0 ? (rangeDiff / firstRow.rate) * 100 : 0;

      if (statsBox) {
        const diffCls = rangeDiff > 0 ? "text-rose-700" : (rangeDiff < 0 ? "text-emerald-700" : "text-slate-700");
        statsBox.innerHTML = `
          <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Tertinggi</div>
            <div class="text-xs sm:text-sm font-extrabold text-slate-900">${fmtMoneterRp(maxV, 0)}</div>
            <div class="text-[10px] text-slate-500">${data[maxIdx].short_label}</div>
          </div>
          <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Terendah</div>
            <div class="text-xs sm:text-sm font-extrabold text-slate-900">${fmtMoneterRp(minV, 0)}</div>
            <div class="text-[10px] text-slate-500">${data[minIdx].short_label}</div>
          </div>
          <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Rata-rata (${data.length} hr)</div>
            <div class="text-xs sm:text-sm font-extrabold text-slate-900">${fmtMoneterRp(avgV, 0)}</div>
            <div class="text-[10px] text-slate-500">${firstRow.short_label} – ${lastRow.short_label}</div>
          </div>
          <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Perubahan Rentang</div>
            <div class="text-xs sm:text-sm font-extrabold ${diffCls}">${fmtMoneterRp(rangeDiff, 0, true)}</div>
            <div class="text-[10px] font-bold ${diffCls}">${fmtMoneterPct(rangePct, true)}</div>
          </div>
        `;
      }

      const W = 720, H = 280;
      const pad = { top: 26, right: 24, bottom: 40, left: 58 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      const padV = Math.max(50, (maxV - minV) * 0.12);
      const yMin = Math.floor((minV - padV) / 50) * 50;
      const yMax = Math.ceil((maxV + padV) / 50) * 50;

      const xOf = (i) => pad.left + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
      const yOf = (v) => pad.top + ((yMax - v) / (yMax - yMin)) * plotH;

      // Grid lines
      let gridSvg = "";
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const gv = yMin + (s / steps) * (yMax - yMin);
        const gy = yOf(gv);
        gridSvg += `
          <line x1="${pad.left}" y1="${gy.toFixed(1)}" x2="${W - pad.right}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3" stroke-width="1" />
          <text x="${pad.left - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="10" font-weight="600">${Math.round(gv).toLocaleString("id-ID")}</text>
        `;
      }

      // Downsample path points gently only if > 800, otherwise keep all exact points (~703 is fast in SVG)
      const lineD = data.map((d, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yOf(d.rate).toFixed(1)}`).join(" ");
      const areaD = `${lineD} L ${xOf(data.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${xOf(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

      // Highlight High, Low, Latest markers
      const xMaxPt = xOf(maxIdx), yMaxPt = yOf(maxV);
      const xMinPt = xOf(minIdx), yMinPt = yOf(minV);
      const xLastPt = xOf(data.length - 1), yLastPt = yOf(lastRow.rate);

      const markersSvg = `
        <g>
          <circle cx="${xMaxPt.toFixed(1)}" cy="${yMaxPt.toFixed(1)}" r="3.6" fill="#dc2626" stroke="#fff" stroke-width="1.4" />
          <text x="${xMaxPt.toFixed(1)}" y="${Math.max(14, yMaxPt - 8).toFixed(1)}" text-anchor="${maxIdx > data.length * 0.85 ? "end" : (maxIdx < data.length * 0.15 ? "start" : "middle")}" fill="#b91c1c" font-size="9.5" font-weight="800">High ${Math.round(maxV).toLocaleString("id-ID")}</text>
        </g>
        <g>
          <circle cx="${xMinPt.toFixed(1)}" cy="${yMinPt.toFixed(1)}" r="3.6" fill="#059669" stroke="#fff" stroke-width="1.4" />
          <text x="${xMinPt.toFixed(1)}" y="${Math.min(pad.top + plotH - 4, yMinPt + 14).toFixed(1)}" text-anchor="${minIdx > data.length * 0.85 ? "end" : (minIdx < data.length * 0.15 ? "start" : "middle")}" fill="#047857" font-size="9.5" font-weight="800">Low ${Math.round(minV).toLocaleString("id-ID")}</text>
        </g>
        <g>
          <circle cx="${xLastPt.toFixed(1)}" cy="${yLastPt.toFixed(1)}" r="4.6" fill="#012b6a" stroke="#ffffff" stroke-width="1.8" />
        </g>
      `;

      // X-axis ticks (6-7 evenly spaced dates)
      let xAxisSvg = "";
      const tickCount = Math.min(7, data.length);
      for (let t = 0; t < tickCount; t++) {
        const idx = tickCount === 1 ? 0 : Math.round((t / (tickCount - 1)) * (data.length - 1));
        const d = data[idx];
        const x = xOf(idx);
        const anchor = t === 0 ? "start" : (t === tickCount - 1 ? "end" : "middle");
        xAxisSvg += `<text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="${anchor}" fill="#64748b" font-size="9.5" font-weight="600">${d.short_label}</text>`;
      }

      chartBox.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
          <div id="moneterJisdorHoverReadout" class="text-slate-600">
            <span class="text-slate-500 font-semibold">Terkini (${lastRow.label}):</span>
            <strong class="text-[#012b6a]">${fmtMoneterRp(lastRow.rate, 2)}</strong>
          </div>
          <span class="text-[10.5px] text-slate-400">Arahkan kursor pada grafik untuk melihat kurs harian</span>
        </div>
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible cursor-crosshair select-none" role="img" aria-label="Grafik Kurs JISDOR USD/IDR" onmousemove="handleJisdorSvgHover(event)" onmouseleave="clearJisdorSvgHover()">
          <defs>
            <linearGradient id="monJisdorGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#0284c7" stop-opacity="0.22" />
              <stop offset="100%" stop-color="#0284c7" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          ${gridSvg}
          <path d="${areaD}" fill="url(#monJisdorGrad)" />
          <path d="${lineD}" fill="none" stroke="#0284c7" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
          ${markersSvg}
          <line id="jisdorHoverLine" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}" stroke="#012b6a" stroke-width="1" stroke-dasharray="3 3" style="opacity:0;pointer-events:none" />
          <circle id="jisdorHoverDot" cx="0" cy="0" r="4.8" fill="#0093dd" stroke="#ffffff" stroke-width="2" style="opacity:0;pointer-events:none" />
          ${xAxisSvg}
        </svg>
      `;

      // Table (newest first; show up to 120 most recent rows of the active filter to keep DOM crisp)
      const rowsDesc = [...data].reverse().slice(0, 120);
      tableBox.innerHTML = `
        <table class="w-full text-xs border-collapse">
          <thead class="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
            <tr class="text-[10.5px] uppercase tracking-wider text-slate-500">
              <th class="text-left py-2 px-2.5 font-extrabold">Tanggal</th>
              <th class="text-right py-2 px-2.5 font-extrabold">Kurs (Rp)</th>
              <th class="text-right py-2 px-2.5 font-extrabold">Harian</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${rowsDesc.map((r, idx) => {
              const d = Number(r.delta || 0);
              const dCls = Math.abs(d) < 0.01
                ? "text-slate-400"
                : (d > 0 ? "text-rose-600 font-bold" : "text-emerald-700 font-bold");
              const dTxt = Math.abs(d) < 0.01 ? "0" : fmtMoneterRp(d, 0, true);
              return `
                <tr class="${idx === 0 ? "bg-sky-50/60" : "hover:bg-slate-50"}">
                  <td class="py-1.5 px-2.5 text-slate-700 font-semibold whitespace-nowrap">${r.short_label}</td>
                  <td class="py-1.5 px-2.5 text-right font-extrabold text-slate-900 whitespace-nowrap">${fmtMoneterIdNum(r.rate, 2)}</td>
                  <td class="py-1.5 px-2.5 text-right whitespace-nowrap ${dCls}">${dTxt}</td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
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
    }
