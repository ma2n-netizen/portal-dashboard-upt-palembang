// ============================================================================
// UI Controller, Diagram Fasor SVG, Peta Impedansi R-X & Riwayat Analisa
// Dashboard Analisa Gangguan Komponen Simetris — PT PLN (Persero) UPT Palembang
// ============================================================================

(function () {
  const HISTORY_KEY = 'pln_sym_fault_history_v1';
  let currentMode = 'primary';
  let phasorViewV = 'phase'; // 'phase' | 'seq' | 'decomp'
  let phasorViewI = 'phase';
  let rxMode = 'abs'; // 'abs' (Kuadran I) | 'signed' (R, X asli)
  let rxChart = null;
  let lastResult = null;
  let allSamplesAnalyzed = [];

  const CAT_COLORS = {
    'Petir': '#38bdf8',
    'Pohon': '#f97316',
    'Ular / Binatang': '#f43f5e',
    'Crane / Alat Berat': '#eab308',
    'Layang-layang': '#ec4899',
    'Kotoran Hewan': '#a855f7'
  };

  function $(id) { return document.getElementById(id); }

  function fmtNum(v, dec = 2) {
    if (!isFinite(v)) return '0';
    return Number(v).toLocaleString('id-ID', {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    });
  }

  function init() {
    // Pre-analyze 23 samples
    allSamplesAnalyzed = (window.FAULT_SAMPLES || []).map(s => ({
      sample: s,
      res: window.SymEngine.analyze({
        mode: 'primary', va: s.va, vb: s.vb, vc: s.vc, ia: s.ia, ib: s.ib, ic: s.ic
      })
    }));

    populateSampleDropdown();
    renderSampleTable();
    renderHistoryTable();
    bindEvents();

    // Load theme preference
    if (localStorage.getItem('pln_sym_theme') === 'pln') {
      document.body.classList.add('theme-pln');
      updateThemeButton();
    }

    // Load default case (Active Dashboard Petir C-N)
    loadSampleById('active-petir');
  }

  function populateSampleDropdown() {
    const sel = $('sample-select');
    if (!sel) return;
    sel.innerHTML = '<option value="">— Pilih 23 Kasus Historis Excel —</option>';
    const groups = {};
    allSamplesAnalyzed.forEach(({ sample }) => {
      if (!groups[sample.category]) groups[sample.category] = [];
      groups[sample.category].push(sample);
    });
    Object.entries(groups).forEach(([cat, items]) => {
      const og = document.createElement('optgroup');
      og.label = `${cat} (${items.length})`;
      items.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = s.name;
        og.appendChild(opt);
      });
      sel.appendChild(og);
    });
  }

  function loadSampleById(id) {
    const found = (window.FAULT_SAMPLES || []).find(s => s.id === id);
    if (!found) return;
    setMode('primary');
    $('in-va-mag').value = found.va[0]; $('in-va-ang').value = found.va[1];
    $('in-vb-mag').value = found.vb[0]; $('in-vb-ang').value = found.vb[1];
    $('in-vc-mag').value = found.vc[0]; $('in-vc-ang').value = found.vc[1];
    $('in-ia-mag').value = found.ia[0]; $('in-ia-ang').value = found.ia[1];
    $('in-ib-mag').value = found.ib[0]; $('in-ib-ang').value = found.ib[1];
    $('in-ic-mag').value = found.ic[0]; $('in-ic-ang').value = found.ic[1];
    $('case-title').value = found.name;
    $('sample-select').value = found.id;
    recalculate();
  }

  function setMode(mode) {
    currentMode = mode;
    const isSec = mode === 'secondary';
    $('ratio-panel').classList.toggle('hidden', !isSec);
    $('btn-mode-prim').className = isSec
      ? 'px-3 py-1.5 rounded-lg text-xs font-semibold transition border border-slate-600/50 text-slate-300 hover:bg-slate-700/60'
      : 'px-3 py-1.5 rounded-lg text-xs font-semibold transition bg-sky-500 text-white shadow-md shadow-sky-500/25';
    $('btn-mode-sec').className = !isSec
      ? 'px-3 py-1.5 rounded-lg text-xs font-semibold transition border border-slate-600/50 text-slate-300 hover:bg-slate-700/60'
      : 'px-3 py-1.5 rounded-lg text-xs font-semibold transition bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25';
    $('unit-v-label').textContent = isSec ? 'Tegangan Sekunder (V)' : 'Tegangan Primer (Volt)';
    $('unit-i-label').textContent = isSec ? 'Arus Sekunder (A)' : 'Arus Primer (Ampere)';
    recalculate();
  }

  function readInput() {
    return {
      mode: currentMode,
      ctPrim: parseFloat($('in-ct-prim').value) || 800,
      ctSec: parseFloat($('in-ct-sec').value) || 1,
      cvtPrim: parseFloat($('in-cvt-prim').value) || 150000,
      cvtSec: parseFloat($('in-cvt-sec').value) || 100,
      va: [parseFloat($('in-va-mag').value) || 0, parseFloat($('in-va-ang').value) || 0],
      vb: [parseFloat($('in-vb-mag').value) || 0, parseFloat($('in-vb-ang').value) || 0],
      vc: [parseFloat($('in-vc-mag').value) || 0, parseFloat($('in-vc-ang').value) || 0],
      ia: [parseFloat($('in-ia-mag').value) || 0, parseFloat($('in-ia-ang').value) || 0],
      ib: [parseFloat($('in-ib-mag').value) || 0, parseFloat($('in-ib-ang').value) || 0],
      ic: [parseFloat($('in-ic-mag').value) || 0, parseFloat($('in-ic-ang').value) || 0],
      context: {
        weather: $('ctx-weather').value,
        reclose: $('ctx-reclose').value
      }
    };
  }

  function recalculate() {
    const inp = readInput();
    const res = window.SymEngine.analyze(inp);
    lastResult = res;

    renderDiagnosisKPI(res);
    renderPhasorSVG('svg-phasor-v', res, 'V', phasorViewV);
    renderPhasorSVG('svg-phasor-i', res, 'I', phasorViewI);
    renderSymTables(res);
    renderNearestMatches(res);
    renderHbsScenarios(res);
    renderRXChart(res);
  }

  function renderDiagnosisKPI(res) {
    $('out-fault-phase').textContent = res.faultPhase;
    $('out-cause-primary').textContent = res.diagnosis.primaryCause;
    $('out-cause-zone').textContent = res.diagnosis.zone;
    $('out-cause-note').textContent = res.diagnosis.secondaryNote;
    $('out-recommendation').textContent = res.diagnosis.recommendation;
    $('out-confidence').textContent = `${res.diagnosis.confidence}%`;

    // Badge styling
    const colorMap = {
      sky: 'bg-sky-500/20 text-sky-300 border-sky-400/40',
      orange: 'bg-orange-500/20 text-orange-300 border-orange-400/40',
      amber: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
      violet: 'bg-violet-500/20 text-violet-300 border-violet-400/40',
      rose: 'bg-rose-500/20 text-rose-300 border-rose-400/40',
      emerald: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
    };
    const badge = $('out-zone-badge');
    badge.className = `inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${colorMap[res.diagnosis.badgeColor] || colorMap.sky}`;
    badge.textContent = res.diagnosis.zone;

    const zm = res.zMetrics;
    $('out-z-complex').textContent = `${zm.text} Ω`;
    $('out-z-mag').textContent = `${fmtNum(zm.mag, 2)} Ω ∠ ${fmtNum(zm.ang, 1)}°`;
    $('out-rx-ratio').textContent = zm.rx >= 999 ? '∞' : fmtNum(zm.rx, 2);
    $('out-xr-ratio').textContent = zm.xr >= 999 ? '∞' : fmtNum(zm.xr, 2);
    $('out-char-angle').textContent = `${fmtNum(zm.charAngle, 1)}°`;

    $('out-i0-i1').textContent = `${fmtNum(res.unbalance.i0_i1, 1)}%`;
    $('out-i2-i1').textContent = `${fmtNum(res.unbalance.i2_i1, 1)}%`;
    $('out-v-sag').textContent = `${fmtNum(res.vSagPct, 1)}%`;
    $('out-in-mag').textContent = `${fmtNum(res.phaseI.N.mag, 1)} A`;
  }

  // ---- DIAGRAM FASOR SVG INTERAKTIF ----
  function renderPhasorSVG(containerId, res, kind, viewMode) {
    const svg = $(containerId);
    if (!svg) return;
    const isLight = document.body.classList.contains('theme-pln');
    const gridStroke = isLight ? '#cbd5e1' : '#334155';
    const labelFill = isLight ? '#475569' : '#94a3b8';

    let vectors = [];
    if (viewMode === 'phase') {
      const src = kind === 'V' ? res.phaseV : res.phaseI;
      vectors = [
        { name: `${kind}A`, c: src.A, color: '#ef4444', dash: '' },
        { name: `${kind}B`, c: src.B, color: '#f59e0b', dash: '' },
        { name: `${kind}C`, c: src.C, color: '#3b82f6', dash: '' },
        { name: `${kind}N`, c: src.N, color: '#a855f7', dash: '5,3' }
      ];
    } else if (viewMode === 'seq') {
      const src = kind === 'V' ? res.seqV : res.seqI;
      vectors = [
        { name: `${kind}1 (+)`, c: src[`${kind}1`], color: '#10b981', dash: '' },
        { name: `${kind}2 (-)`, c: src[`${kind}2`], color: '#f97316', dash: '' },
        { name: `${kind}0 (0)`, c: src[`${kind}0`], color: '#06b6d4', dash: '5,3' }
      ];
    } else {
      // Dekomposisi fasa terganggu utama
      const fp = res.faultPhase.startsWith('B') ? 'B' : (res.faultPhase.startsWith('C') ? 'C' : 'A');
      const d = kind === 'V' ? res.decompV[fp] : res.decompI[fp];
      vectors = [
        { name: `${kind}${fp} Total`, c: window.SymEngine.toPolar(d.total), color: '#ef4444', dash: '' },
        { name: `${kind}${fp}1 (+)`, c: window.SymEngine.toPolar(d.pos), color: '#10b981', dash: '' },
        { name: `${kind}${fp}2 (-)`, c: window.SymEngine.toPolar(d.neg), color: '#f97316', dash: '' },
        { name: `${kind}${fp}0 (0)`, c: window.SymEngine.toPolar(d.zero), color: '#06b6d4', dash: '4,3' }
      ];
    }

    const maxMag = Math.max(...vectors.map(v => v.c.mag), 1);
    const cx = 160, cy = 160, R = 118;

    let html = `
      <defs>
        ${vectors.map((v, idx) => `
          <marker id="arr-${containerId}-${idx}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="${v.color}" />
          </marker>
        `).join('')}
      </defs>
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${gridStroke}" stroke-width="1" />
      <circle cx="${cx}" cy="${cy}" r="${R * 0.66}" fill="none" stroke="${gridStroke}" stroke-width="0.8" stroke-dasharray="3,3" />
      <circle cx="${cx}" cy="${cy}" r="${R * 0.33}" fill="none" stroke="${gridStroke}" stroke-width="0.8" stroke-dasharray="3,3" />
      <line x1="${cx - R - 10}" y1="${cy}" x2="${cx + R + 10}" y2="${cy}" stroke="${gridStroke}" stroke-width="1" />
      <line x1="${cx}" y1="${cy - R - 10}" x2="${cx}" y2="${cy + R + 10}" stroke="${gridStroke}" stroke-width="1" />
      <text x="${cx + R + 14}" y="${cy + 4}" font-size="10" fill="${labelFill}" font-weight="600">0°</text>
      <text x="${cx - 9}" y="${cy - R - 14}" font-size="10" fill="${labelFill}" font-weight="600">90°</text>
      <text x="${cx - R - 32}" y="${cy + 4}" font-size="10" fill="${labelFill}" font-weight="600">180°</text>
      <text x="${cx - 12}" y="${cy + R + 22}" font-size="10" fill="${labelFill}" font-weight="600">270°</text>
    `;

    vectors.forEach((v, idx) => {
      const len = (v.c.mag / maxMag) * R;
      if (len < 1) return;
      const x2 = cx + (v.c.re / maxMag) * R;
      const y2 = cy - (v.c.im / maxMag) * R; // Y SVG ke bawah
      const lx = cx + (v.c.re / maxMag) * (R + 14);
      const ly = cy - (v.c.im / maxMag) * (R + 14);
      html += `
        <line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"
              stroke="${v.color}" stroke-width="2.6" ${v.dash ? `stroke-dasharray="${v.dash}"` : ''}
              marker-end="url(#arr-${containerId}-${idx})">
          <title>${v.name}: ${fmtNum(v.c.mag, 2)} ∠ ${fmtNum(v.c.ang, 1)}°</title>
        </line>
        <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" font-size="10.5" font-weight="700"
              fill="${v.color}" text-anchor="middle" dominant-baseline="middle">${v.name}</text>
      `;
    });

    svg.innerHTML = html;

    // Legend bawah
    const legEl = $(`${containerId}-legend`);
    if (legEl) {
      const unit = kind === 'V' ? 'V' : 'A';
      legEl.innerHTML = vectors.map(v => `
        <div class="flex items-center justify-between text-[11px] px-2 py-1 rounded bg-slate-800/40 border border-slate-700/40">
          <span class="flex items-center gap-1.5 font-semibold">
            <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:${v.color}"></span>
            ${v.name}
          </span>
          <span class="font-mono text-slate-300">${fmtNum(v.c.mag, 1)} ${unit} ∠ ${fmtNum(v.c.ang, 1)}°</span>
        </div>
      `).join('');
    }
  }

  // ---- TABEL KOMPONEN SIMETRIS ----
  function renderSymTables(res) {
    const rowsI = [
      ['IA', res.phaseI.A], ['IB', res.phaseI.B], ['IC', res.phaseI.C], ['IN (3·I0)', res.phaseI.N],
      ['I0 (Urutan Nol)', res.seqI.I0], ['I1 (Urutan Positif)', res.seqI.I1], ['I2 (Urutan Negatif)', res.seqI.I2]
    ];
    const rowsV = [
      ['VA', res.phaseV.A], ['VB', res.phaseV.B], ['VC', res.phaseV.C], ['VN (3·V0)', res.phaseV.N],
      ['V0 (Urutan Nol)', res.seqV.V0], ['V1 (Urutan Positif)', res.seqV.V1], ['V2 (Urutan Negatif)', res.seqV.V2]
    ];

    const buildRows = (rows, dec) => rows.map(([lbl, p], idx) => `
      <tr class="border-b border-slate-700/40 ${idx >= 4 ? 'bg-sky-500/5 font-medium' : ''}">
        <td class="py-1.5 px-2.5 font-semibold">${lbl}</td>
        <td class="py-1.5 px-2.5 text-right font-mono">${fmtNum(p.mag, dec)}</td>
        <td class="py-1.5 px-2.5 text-right font-mono">${fmtNum(p.ang, 2)}°</td>
        <td class="py-1.5 px-2.5 text-right font-mono">${fmtNum(p.re, dec)}</td>
        <td class="py-1.5 px-2.5 text-right font-mono">${fmtNum(p.im, dec)}</td>
      </tr>
    `).join('');

    $('tbl-sym-i').innerHTML = buildRows(rowsI, 2);
    $('tbl-sym-v').innerHTML = buildRows(rowsV, 1);
  }

  // ---- TOP 3 KASUS HISTORIS TERDEKAT ----
  function renderNearestMatches(res) {
    const matches = window.SymEngine.findNearestSamples(res, window.FAULT_SAMPLES || [], 3);
    const el = $('nearest-matches');
    if (!el) return;
    el.innerHTML = matches.map((m, i) => {
      const col = CAT_COLORS[m.sample.category] || '#38bdf8';
      return `
        <div class="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-800/50 border border-slate-700/50 hover:border-sky-500/50 transition">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold px-1.5 py-0.5 rounded" style="background:${col}25;color:${col}">#${i + 1} ${m.sample.category}</span>
              <span class="text-xs font-semibold truncate">${m.sample.name}</span>
            </div>
            <div class="text-[11px] text-slate-400 mt-0.5 font-mono">
              Fasa: ${m.result.faultPhase} · |Z|=${fmtNum(m.result.zMetrics.mag, 1)} Ω · θ=${fmtNum(m.result.zMetrics.charAngle, 1)}° · |X/R|=${fmtNum(m.result.zMetrics.xr, 2)}
            </div>
          </div>
          <div class="text-right shrink-0">
            <div class="text-sm font-extrabold text-sky-400">${m.similarity}%</div>
            <button onclick="window._loadSample('${m.sample.id}')" class="text-[10px] text-slate-400 hover:text-sky-300 underline">Muat</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // ---- TAB 3: 4 SKENARIO HBS ----
  function renderHbsScenarios(res) {
    const el = $('hbs-scenarios-grid');
    if (!el) return;
    el.innerHTML = Object.entries(res.scenarios).map(([key, sc]) => {
      const isActive = key === res.activeKey && res.faultCategory !== 'normal';
      const zm = sc.metrics;
      return `
        <div class="glass-card rounded-xl p-4 border ${isActive ? 'border-sky-400 ring-2 ring-sky-500/30' : 'border-slate-700/50'}">
          <div class="flex items-center justify-between gap-2 mb-2">
            <h4 class="text-sm font-bold">${sc.label}</h4>
            ${isActive ? '<span class="px-2 py-0.5 text-[10px] font-bold rounded-full bg-sky-500 text-white">AKTIF</span>' : ''}
          </div>
          <div class="text-[11px] font-mono text-slate-400 mb-3">${sc.formula}</div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="p-2 rounded bg-slate-900/40">
              <div class="text-[10px] text-slate-400">Impedansi Z</div>
              <div class="font-mono font-bold text-sky-300">${zm.text} Ω</div>
            </div>
            <div class="p-2 rounded bg-slate-900/40">
              <div class="text-[10px] text-slate-400">|Z| &amp; Sudut θ</div>
              <div class="font-mono font-bold">${fmtNum(zm.mag, 2)} Ω (${fmtNum(zm.charAngle, 1)}°)</div>
            </div>
            <div class="p-2 rounded bg-slate-900/40">
              <div class="text-[10px] text-slate-400">|R / X|</div>
              <div class="font-mono font-semibold">${zm.rx >= 999 ? '∞' : fmtNum(zm.rx, 3)}</div>
            </div>
            <div class="p-2 rounded bg-slate-900/40">
              <div class="text-[10px] text-slate-400">|X / R|</div>
              <div class="font-mono font-semibold">${zm.xr >= 999 ? '∞' : fmtNum(zm.xr, 3)}</div>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // ---- TAB 2: GRAFIK PETA IMPEDANSI R-X ----
  function renderRXChart(activeRes) {
    const canvas = $('chart-rx-plane');
    if (!canvas || typeof Chart === 'undefined') return;

    const isLight = document.body.classList.contains('theme-pln');
    const textColor = isLight ? '#1e293b' : '#cbd5e1';
    const gridColor = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(148,163,184,0.12)';

    const byCat = {};
    allSamplesAnalyzed.forEach(({ sample, res }) => {
      if (!byCat[sample.category]) byCat[sample.category] = [];
      const x = rxMode === 'abs' ? Math.abs(res.zMetrics.re) : res.zMetrics.re;
      const y = rxMode === 'abs' ? Math.abs(res.zMetrics.im) : res.zMetrics.im;
      byCat[sample.category].push({
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        label: `${sample.name} (${res.faultPhase}, θ=${res.zMetrics.charAngle.toFixed(1)}°)`
      });
    });

    const datasets = Object.entries(byCat).map(([cat, pts]) => ({
      label: cat,
      data: pts,
      backgroundColor: CAT_COLORS[cat] || '#94a3b8',
      borderColor: '#ffffff',
      borderWidth: 1,
      pointRadius: 6,
      pointHoverRadius: 9
    }));

    // Garis batas sudut karakteristik (pada mode abs Kuadran I)
    if (rxMode === 'abs') {
      datasets.push(
        {
          label: 'Batas 45° (R = X)',
          type: 'line',
          data: [{ x: 0, y: 0 }, { x: 350, y: 350 }],
          borderColor: 'rgba(249,115,22,0.55)',
          borderDash: [6, 4],
          borderWidth: 1.5,
          pointRadius: 0
        },
        {
          label: 'Batas 69° (|X/R| = 2.6)',
          type: 'line',
          data: [{ x: 0, y: 0 }, { x: 135, y: 351 }],
          borderColor: 'rgba(168,85,247,0.55)',
          borderDash: [4, 4],
          borderWidth: 1.5,
          pointRadius: 0
        },
        {
          label: 'Batas 11.3° (|R/X| = 5)',
          type: 'line',
          data: [{ x: 0, y: 0 }, { x: 600, y: 120 }],
          borderColor: 'rgba(234,179,8,0.65)',
          borderDash: [4, 4],
          borderWidth: 1.5,
          pointRadius: 0
        }
      );
    }

    // Titik gangguan aktif
    if (activeRes && activeRes.faultCategory !== 'normal') {
      const ax = rxMode === 'abs' ? Math.abs(activeRes.zMetrics.re) : activeRes.zMetrics.re;
      const ay = rxMode === 'abs' ? Math.abs(activeRes.zMetrics.im) : activeRes.zMetrics.im;
      datasets.unshift({
        label: '★ GANGGUAN AKTIF',
        data: [{ x: Number(ax.toFixed(2)), y: Number(ay.toFixed(2)), label: `Aktif (${activeRes.faultPhase}, θ=${activeRes.zMetrics.charAngle.toFixed(1)}°)` }],
        backgroundColor: '#ef4444',
        borderColor: '#fef08a',
        borderWidth: 3,
        pointStyle: 'star',
        pointRadius: 13,
        pointHoverRadius: 15
      });
    }

    if (rxChart) rxChart.destroy();
    rxChart = new Chart(canvas.getContext('2d'), {
      type: 'scatter',
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: textColor, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              label: ctx => {
                const raw = ctx.raw;
                return raw.label ? `${raw.label} → (${raw.x}, ${raw.y}) Ω` : `${ctx.dataset.label}: (${raw.x}, ${raw.y})`;
              }
            }
          }
        },
        scales: {
          x: {
            title: { display: true, text: rxMode === 'abs' ? 'Resistansi |R| (Ω)' : 'Resistansi R (Ω)', color: textColor },
            ticks: { color: textColor },
            grid: { color: gridColor }
          },
          y: {
            title: { display: true, text: rxMode === 'abs' ? 'Reaktansi |X| (Ω)' : 'Reaktansi X (Ω)', color: textColor },
            ticks: { color: textColor },
            grid: { color: gridColor }
          }
        }
      }
    });
  }

  // ---- TABEL 23 KASUS HISTORIS ----
  function renderSampleTable(filterCat = 'ALL') {
    const tbody = $('tbl-samples-body');
    if (!tbody) return;
    const filtered = filterCat === 'ALL'
      ? allSamplesAnalyzed
      : allSamplesAnalyzed.filter(x => x.sample.category === filterCat);

    tbody.innerHTML = filtered.map(({ sample, res }) => {
      const col = CAT_COLORS[sample.category] || '#38bdf8';
      return `
        <tr class="border-b border-slate-700/40 hover:bg-slate-800/40 transition">
          <td class="py-2 px-3 font-medium">${sample.name}</td>
          <td class="py-2 px-3">
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold" style="background:${col}22;color:${col}">${sample.category}</span>
          </td>
          <td class="py-2 px-3 text-center font-mono font-bold">${res.faultPhase}</td>
          <td class="py-2 px-3 text-right font-mono">${fmtNum(res.zMetrics.re, 1)}</td>
          <td class="py-2 px-3 text-right font-mono">${fmtNum(res.zMetrics.im, 1)}</td>
          <td class="py-2 px-3 text-right font-mono">${fmtNum(res.zMetrics.charAngle, 1)}°</td>
          <td class="py-2 px-3 text-right font-mono">${fmtNum(res.zMetrics.xr, 2)}</td>
          <td class="py-2 px-3 text-center">
            <button onclick="window._loadSample('${sample.id}'); window._switchTab('calc');"
              class="px-2.5 py-1 rounded bg-sky-500/20 hover:bg-sky-500 text-sky-300 hover:text-white text-xs font-semibold transition">
              Uji
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  // ---- RIWAYAT ANALISA (LOCALSTORAGE) ----
  function getHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; }
  }
  function saveCurrentToHistory() {
    if (!lastResult) return;
    const hist = getHistory();
    const inp = readInput();
    hist.unshift({
      id: Date.now(),
      timestamp: new Date().toLocaleString('id-ID'),
      title: $('case-title').value.trim() || `Kasus ${lastResult.faultPhase}`,
      faultPhase: lastResult.faultPhase,
      cause: lastResult.diagnosis.primaryCause,
      zText: lastResult.zMetrics.text,
      theta: lastResult.zMetrics.charAngle.toFixed(1),
      xr: lastResult.zMetrics.xr.toFixed(2),
      input: inp
    });
    localStorage.setItem(HISTORY_KEY, JSON.stringify(hist.slice(0, 50)));
    renderHistoryTable();
    alert('Hasil analisa tersimpan ke Riwayat Lokal.');
  }
  function renderHistoryTable() {
    const tbody = $('tbl-history-body');
    if (!tbody) return;
    const hist = getHistory();
    if (!hist.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="py-4 text-center text-slate-400 text-xs">Belum ada riwayat analisa tersimpan.</td></tr>';
      return;
    }
    tbody.innerHTML = hist.map((h, i) => `
      <tr class="border-b border-slate-700/40">
        <td class="py-2 px-3 text-xs text-slate-400">${h.timestamp}</td>
        <td class="py-2 px-3 font-semibold text-xs">${h.title}</td>
        <td class="py-2 px-3 text-center font-mono font-bold text-xs">${h.faultPhase}</td>
        <td class="py-2 px-3 font-mono text-xs">${h.zText} Ω (θ=${h.theta}°)</td>
        <td class="py-2 px-3 text-xs">${h.cause}</td>
        <td class="py-2 px-3 text-center">
          <button onclick="window._loadHistory(${i})" class="text-xs text-sky-400 hover:underline mr-2">Muat</button>
          <button onclick="window._delHistory(${i})" class="text-xs text-rose-400 hover:underline">Hapus</button>
        </td>
      </tr>
    `).join('');
  }

  function exportCSV() {
    const hist = getHistory();
    const rows = [['Waktu', 'Nama Kasus', 'Fasa', 'Impedansi Z (Ohm)', 'Sudut Theta (deg)', '|X/R|', 'Prediksi Penyebab']];
    if (hist.length) {
      hist.forEach(h => rows.push([h.timestamp, h.title, h.faultPhase, h.zText, h.theta, h.xr, h.cause]));
    } else if (lastResult) {
      rows.push([
        new Date().toLocaleString('id-ID'),
        $('case-title').value || 'Kasus Aktif',
        lastResult.faultPhase,
        lastResult.zMetrics.text,
        lastResult.zMetrics.charAngle.toFixed(1),
        lastResult.zMetrics.xr.toFixed(2),
        lastResult.diagnosis.primaryCause
      ]);
    }
    const csv = rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Analisa_Komponen_Simetris_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  // ---- QUICK PASTE DARI EXCEL / DFR ----
  function applyQuickPaste() {
    const raw = $('quick-paste-area').value.trim();
    if (!raw) return;
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 3) {
      alert('Masukkan minimal 3 baris (Fasa A, B, C) dengan 4 angka per baris: V_mag  V_ang  I_mag  I_ang');
      return;
    }
    const parseLine = l => l.replace(/,/g, '.').split(/[\t; ]+/).map(Number).filter(n => !isNaN(n));
    const parsed = lines.slice(0, 3).map(parseLine);
    if (parsed.some(p => p.length < 4)) {
      alert('Setiap baris harus memiliki minimal 4 angka: V_mag, V_ang, I_mag, I_ang');
      return;
    }
    const ids = [['va', 'ia'], ['vb', 'ib'], ['vc', 'ic']];
    ids.forEach(([vk, ik], idx) => {
      $(`in-${vk}-mag`).value = parsed[idx][0];
      $(`in-${vk}-ang`).value = parsed[idx][1];
      $(`in-${ik}-mag`).value = parsed[idx][2];
      $(`in-${ik}-ang`).value = parsed[idx][3];
    });
    $('quick-paste-modal').classList.add('hidden');
    $('quick-paste-area').value = '';
    recalculate();
  }

  function switchTab(tabId) {
    ['calc', 'rx', 'hbs'].forEach(t => {
      $(`tab-panel-${t}`).classList.toggle('hidden', t !== tabId);
      const btn = $(`tab-btn-${t}`);
      if (t === tabId) {
        btn.className = 'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-sky-500 text-white shadow-lg shadow-sky-500/25 transition';
      } else {
        btn.className = 'px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-300 hover:bg-slate-800/70 border border-slate-700/50 transition';
      }
    });
    if (tabId === 'rx' && lastResult) renderRXChart(lastResult);
  }

  function updateThemeButton() {
    const isLight = document.body.classList.contains('theme-pln');
    $('btn-theme').textContent = isLight ? '🌙 Mode Gelap' : '☀️ Tema PLN Cerah';
  }

  function bindEvents() {
    // Live recalc on any input change
    document.querySelectorAll('.calc-input').forEach(el => {
      el.addEventListener('input', recalculate);
      el.addEventListener('change', recalculate);
    });

    $('sample-select').addEventListener('change', e => {
      if (e.target.value) loadSampleById(e.target.value);
    });

    $('btn-mode-prim').addEventListener('click', () => setMode('primary'));
    $('btn-mode-sec').addEventListener('click', () => setMode('secondary'));

    $('btn-theme').addEventListener('click', () => {
      document.body.classList.toggle('theme-pln');
      localStorage.setItem('pln_sym_theme', document.body.classList.contains('theme-pln') ? 'pln' : 'dark');
      updateThemeButton();
      recalculate();
    });

    $('phasor-v-mode').addEventListener('change', e => { phasorViewV = e.target.value; recalculate(); });
    $('phasor-i-mode').addEventListener('change', e => { phasorViewI = e.target.value; recalculate(); });
    $('rx-axis-mode').addEventListener('change', e => { rxMode = e.target.value; renderRXChart(lastResult); });
    $('filter-sample-cat').addEventListener('change', e => renderSampleTable(e.target.value));

    $('btn-save-history').addEventListener('click', saveCurrentToHistory);
    $('btn-export-csv').addEventListener('click', exportCSV);
    $('btn-print').addEventListener('click', () => window.print());

    $('btn-open-paste').addEventListener('click', () => $('quick-paste-modal').classList.remove('hidden'));
    $('btn-close-paste').addEventListener('click', () => $('quick-paste-modal').classList.add('hidden'));
    $('btn-apply-paste').addEventListener('click', applyQuickPaste);

    $('tab-btn-calc').addEventListener('click', () => switchTab('calc'));
    $('tab-btn-rx').addEventListener('click', () => switchTab('rx'));
    $('tab-btn-hbs').addEventListener('click', () => switchTab('hbs'));

    // Global helpers for inline buttons & OCR module
    window._loadSample = loadSampleById;
    window._switchTab = switchTab;
    window._applyOcrData = data => {
      setMode(data.mode || 'primary');
      $('in-va-mag').value = data.va[0]; $('in-va-ang').value = data.va[1];
      $('in-vb-mag').value = data.vb[0]; $('in-vb-ang').value = data.vb[1];
      $('in-vc-mag').value = data.vc[0]; $('in-vc-ang').value = data.vc[1];
      $('in-ia-mag').value = data.ia[0]; $('in-ia-ang').value = data.ia[1];
      $('in-ib-mag').value = data.ib[0]; $('in-ib-ang').value = data.ib[1];
      $('in-ic-mag').value = data.ic[0]; $('in-ic-ang').value = data.ic[1];
      if (!$('case-title').value.trim()) {
        $('case-title').value = `Hasil Scan Foto DFR (${new Date().toLocaleTimeString('id-ID')})`;
      }
      recalculate();
      switchTab('calc');
    };
    window._loadHistory = idx => {
      const h = getHistory()[idx];
      if (!h) return;
      setMode(h.input.mode || 'primary');
      $('in-va-mag').value = h.input.va[0]; $('in-va-ang').value = h.input.va[1];
      $('in-vb-mag').value = h.input.vb[0]; $('in-vb-ang').value = h.input.vb[1];
      $('in-vc-mag').value = h.input.vc[0]; $('in-vc-ang').value = h.input.vc[1];
      $('in-ia-mag').value = h.input.ia[0]; $('in-ia-ang').value = h.input.ia[1];
      $('in-ib-mag').value = h.input.ib[0]; $('in-ib-ang').value = h.input.ib[1];
      $('in-ic-mag').value = h.input.ic[0]; $('in-ic-ang').value = h.input.ic[1];
      $('case-title').value = h.title;
      recalculate();
      switchTab('calc');
    };
    window._delHistory = idx => {
      const hist = getHistory();
      hist.splice(idx, 1);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(hist));
      renderHistoryTable();
    };
  }

  document.addEventListener('DOMContentLoaded', init);
})();
