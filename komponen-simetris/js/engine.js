// ============================================================================
// Mesin Perhitungan Komponen Simetris & Analisa Gangguan Transmisi (Rev03)
// PT PLN (Persero) UPT Palembang — Pengembangan dari Komponen Simetris Rev02-10
// ============================================================================

window.SymEngine = (function () {
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  // Operasi Bilangan Kompleks
  function fromPolar(mag, deg) {
    const r = Number(mag) || 0;
    const rad = (Number(deg) || 0) * DEG2RAD;
    return { re: r * Math.cos(rad), im: r * Math.sin(rad) };
  }

  function add(a, b) { return { re: a.re + b.re, im: a.im + b.im }; }
  function sub(a, b) { return { re: a.re - b.re, im: a.im - b.im }; }
  function mul(a, b) {
    return {
      re: a.re * b.re - a.im * b.im,
      im: a.re * b.im + a.im * b.re
    };
  }
  function scale(a, k) { return { re: a.re * k, im: a.im * k }; }
  function div(a, b) {
    const denom = b.re * b.re + b.im * b.im;
    if (denom < 1e-12) return { re: 0, im: 0 };
    return {
      re: (a.re * b.re + a.im * b.im) / denom,
      im: (a.im * b.re - a.re * b.im) / denom
    };
  }
  function abs(c) { return Math.hypot(c.re, c.im); }
  function angleDeg(c) {
    if (abs(c) < 1e-12) return 0;
    return Math.atan2(c.im, c.re) * RAD2DEG;
  }
  function toPolar(c) {
    return { mag: abs(c), ang: angleDeg(c), re: c.re, im: c.im };
  }
  function formatComplex(c, dec = 2) {
    const sign = c.im >= 0 ? '+' : '-';
    return `${c.re.toFixed(dec)} ${sign} j${Math.abs(c.im).toFixed(dec)}`;
  }

  // Operator Fortescue: a = 1∠120°, a² = 1∠240°
  const OP_A = fromPolar(1, 120);
  const OP_A2 = fromPolar(1, 240);

  /**
   * Hitung seluruh parameter komponen simetris, deteksi fasa, impedansi 4 skenario HBS,
   * dan klasifikasi penyebab gangguan.
   *
   * @param {Object} input
   *   mode: 'primary' | 'secondary'
   *   ctPrim, ctSec, cvtPrim, cvtSec (dipakai bila mode === 'secondary')
   *   va, vb, vc: [mag, angleDeg]
   *   ia, ib, ic: [mag, angleDeg]
   *   context: { weather: 'unknown'|'lightning'|'clear'|'rain', reclose: 'unknown'|'success'|'trip' }
   */
  function analyze(input) {
    const mode = input.mode || 'primary';
    let vFactor = 1;
    let iFactor = 1;

    if (mode === 'secondary') {
      const ctP = Number(input.ctPrim) || 800;
      const ctS = Number(input.ctSec) || 1;
      const cvtP = Number(input.cvtPrim) || 150000;
      const cvtS = Number(input.cvtSec) || 100;
      iFactor = ctP / ctS;
      vFactor = cvtP / cvtS;
    }

    const VA = fromPolar((Number(input.va[0]) || 0) * vFactor, input.va[1]);
    const VB = fromPolar((Number(input.vb[0]) || 0) * vFactor, input.vb[1]);
    const VC = fromPolar((Number(input.vc[0]) || 0) * vFactor, input.vc[1]);

    const IA = fromPolar((Number(input.ia[0]) || 0) * iFactor, input.ia[1]);
    const IB = fromPolar((Number(input.ib[0]) || 0) * iFactor, input.ib[1]);
    const IC = fromPolar((Number(input.ic[0]) || 0) * iFactor, input.ic[1]);

    // Residual / Netral (Fix bug Primary!G6 & Secondary!G12)
    const VN = add(add(VA, VB), VC);
    const IN = add(add(IA, IB), IC);

    // Komponen Simetris Arus
    const I0 = scale(IN, 1 / 3);
    const I1 = scale(add(add(IA, mul(OP_A, IB)), mul(OP_A2, IC)), 1 / 3);
    const I2 = scale(add(add(IA, mul(OP_A2, IB)), mul(OP_A, IC)), 1 / 3);

    // Komponen Simetris Tegangan
    const V0 = scale(VN, 1 / 3);
    const V1 = scale(add(add(VA, mul(OP_A, VB)), mul(OP_A2, VC)), 1 / 3);
    const V2 = scale(add(add(VA, mul(OP_A2, VB)), mul(OP_A, VC)), 1 / 3);

    // Dekomposisi per Fasa (Fix bug Vb0 = V0)
    const decompI = {
      A: { pos: I1, neg: I2, zero: I0, total: IA },
      B: { pos: mul(OP_A2, I1), neg: mul(OP_A, I2), zero: I0, total: IB },
      C: { pos: mul(OP_A, I1), neg: mul(OP_A2, I2), zero: I0, total: IC }
    };
    const decompV = {
      A: { pos: V1, neg: V2, zero: V0, total: VA },
      B: { pos: mul(OP_A2, V1), neg: mul(OP_A, V2), zero: V0, total: VB },
      C: { pos: mul(OP_A, V1), neg: mul(OP_A2, V2), zero: V0, total: VC }
    };

    // Rasio Ketidakseimbangan
    const mI0 = abs(I0), mI1 = abs(I1), mI2 = abs(I2);
    const mV0 = abs(V0), mV1 = abs(V1), mV2 = abs(V2);
    const unbalance = {
      i2_i1: mI1 > 1e-6 ? (mI2 / mI1) * 100 : 0,
      i0_i1: mI1 > 1e-6 ? (mI0 / mI1) * 100 : 0,
      v2_v1: mV1 > 1e-6 ? (mV2 / mV1) * 100 : 0,
      v0_v1: mV1 > 1e-6 ? (mV0 / mV1) * 100 : 0
    };

    // Deteksi Fasa Terganggu (Fix bug urutan A-B vs A-B-N & tambah B-C, A-C, A-B-C-N)
    const iMags = [abs(IA), abs(IB), abs(IC)];
    const vMags = [abs(VA), abs(VB), abs(VC)];
    const phases = ['A', 'B', 'C'];
    const iSorted = [0, 1, 2].map(idx => ({ idx, p: phases[idx], mag: iMags[idx] })).sort((x, y) => y.mag - x.mag);
    const vSorted = [0, 1, 2].map(idx => ({ idx, p: phases[idx], mag: vMags[idx] })).sort((x, y) => x.mag - y.mag);

    const iMax = iSorted[0].mag;
    const vMax = Math.max(...vMags, 1);
    const vMin = vSorted[0].mag;
    const vSagPct = ((vMax - vMin) / vMax) * 100;

    let faultPhase = 'Normal';
    let faultCategory = 'normal'; // '1ph-g' | '2ph-g' | '2ph' | '3ph' | 'normal'
    const hasGround = mI0 > 0.1 * Math.max(mI1, 1);

    if (iMax < 10 && vSagPct < 10) {
      faultPhase = 'Normal';
      faultCategory = 'normal';
    } else if (iSorted[2].mag > 0.72 * iMax && mI2 < 0.25 * mI1 && mI0 < 0.25 * mI1) {
      faultPhase = 'A-B-C-N';
      faultCategory = '3ph';
    } else if (iSorted[1].mag > 0.55 * iMax && iSorted[2].mag < 0.4 * iMax) {
      const pair = [iSorted[0].p, iSorted[1].p].sort();
      if (hasGround) {
        faultPhase = `${pair[0]}-${pair[1]}-N`;
        faultCategory = '2ph-g';
      } else {
        faultPhase = `${pair[0]}-${pair[1]}`;
        faultCategory = '2ph';
      }
    } else {
      // 1 Fasa ke Tanah: utamakan fasa arus terbesar (konfirmasi tegangan terendah bila dekat)
      faultPhase = `${iSorted[0].p}-N`;
      faultCategory = '1ph-g';
    }

    // Perhitungan 4 Skenario Impedansi Gangguan (HBS)
    const Z_AG = div(scale(VA, 3), IA);
    const Z_BG = div(scale(VB, 3), IB);
    const Z_CG = div(scale(VC, 3), IC);
    const Z_2PHG = mI0 > 1e-6 ? scale(div(sub(V1, V0), I0), -1) : { re: 0, im: 0 };
    const Z_3PH = mI1 > 1e-6 ? div(VA, I1) : { re: 0, im: 0 };

    // 2 Fasa Antar-Fasa (Exact Line-to-Line Z = (Vp1 - Vp2) / (Ip1 - Ip2))
    const Vs = [VA, VB, VC];
    const Is = [IA, IB, IC];
    const p1 = iSorted[0].idx;
    const p2 = iSorted[1].idx;
    const Z_2PH = div(sub(Vs[p1], Vs[p2]), sub(Is[p1], Is[p2]));
    const Z_2PH_EXCEL = scale(div(scale(VC, Math.sqrt(3)), IC), 0.5);

    const scenarios = {
      'A-N': { label: 'HBS 1 Fasa ke Tanah (A-G)', formula: '3Zf + Z1 + Z2 + Z0 = 3·VA / IA', z: Z_AG },
      'B-N': { label: 'HBS 1 Fasa ke Tanah (B-G)', formula: '3Zf + Z1 + Z2 + Z0 = 3·VB / IB', z: Z_BG },
      'C-N': { label: 'HBS 1 Fasa ke Tanah (C-G)', formula: '3Zf + Z1 + Z2 + Z0 = 3·VC / IC', z: Z_CG },
      '2PH-G': { label: 'HBS 2 Fasa ke Tanah', formula: '3Zf = -(V1 - V0) / I0', z: Z_2PHG },
      '2PH': { label: 'HBS 2 Fasa Antar-Fasa', formula: 'Z_LL = (Vp1 - Vp2) / (Ip1 - Ip2)', z: Z_2PH, zExcel: Z_2PH_EXCEL },
      '3PH': { label: 'HBS 3 Fasa ke Tanah', formula: 'Z1 + Zf = VA / I1', z: Z_3PH }
    };

    // Pilih Impedansi Aktif sesuai Fasa Terganggu
    let activeKey = 'C-N';
    if (faultPhase === 'A-N') activeKey = 'A-N';
    else if (faultPhase === 'B-N') activeKey = 'B-N';
    else if (faultPhase === 'C-N') activeKey = 'C-N';
    else if (faultCategory === '2ph-g') activeKey = '2PH-G';
    else if (faultCategory === '2ph') activeKey = '2PH';
    else if (faultCategory === '3ph') activeKey = '3PH';

    const activeZ = faultCategory === 'normal' ? { re: 0, im: 0 } : scenarios[activeKey].z;
    const zMetrics = calcZMetrics(activeZ);

    // Klasifikasi Penyebab Berbasis Karakter Impedansi + Konteks
    const diagnosis = classifyFault(zMetrics, faultPhase, faultCategory, input.context || {});

    return {
      mode,
      vFactor,
      iFactor,
      phaseV: { A: toPolar(VA), B: toPolar(VB), C: toPolar(VC), N: toPolar(VN) },
      phaseI: { A: toPolar(IA), B: toPolar(IB), C: toPolar(IC), N: toPolar(IN) },
      seqV: { V0: toPolar(V0), V1: toPolar(V1), V2: toPolar(V2) },
      seqI: { I0: toPolar(I0), I1: toPolar(I1), I2: toPolar(I2) },
      decompI,
      decompV,
      unbalance,
      vSagPct,
      faultPhase,
      faultCategory,
      activeKey,
      activeZ,
      zMetrics,
      scenarios: Object.fromEntries(
        Object.entries(scenarios).map(([k, v]) => [k, { ...v, metrics: calcZMetrics(v.z) }])
      ),
      diagnosis
    };
  }

  function calcZMetrics(z) {
    const mag = abs(z);
    const absR = Math.abs(z.re);
    const absX = Math.abs(z.im);
    const ang = angleDeg(z);
    // Sudut karakteristik impedansi di kuadran I: atan(|X| / |R|) ∈ [0°, 90°]
    const charAngle = (absR < 1e-9 && absX < 1e-9) ? 0 : Math.atan2(absX, absR) * RAD2DEG;
    const rx = absX > 1e-9 ? absR / absX : (absR > 1e-9 ? 999 : 0);
    const xr = absR > 1e-9 ? absX / absR : (absX > 1e-9 ? 999 : 0);
    return {
      re: z.re,
      im: z.im,
      mag,
      ang,
      charAngle,
      rx,
      xr,
      text: formatComplex(z, 2)
    };
  }

  function classifyFault(zm, faultPhase, faultCategory, ctx) {
    if (faultCategory === 'normal') {
      return {
        zone: 'Sistem Normal / Seimbang',
        primaryCause: 'Tidak Terdeteksi Gangguan',
        secondaryNote: 'Arus fasa rendah dan profil tegangan dalam batas seimbang.',
        badgeColor: 'emerald',
        confidence: 98,
        recommendation: 'Tidak diperlukan tindakan inspeksi gangguan.'
      };
    }

    const { rx, xr, charAngle, mag } = zm;
    let zone, primaryCause, secondaryNote, badgeColor, confidence, recommendation;

    if (rx >= 5.0 || charAngle <= 11.5) {
      zone = 'Zona Ultra-Resistif (High-Z)';
      primaryCause = 'Crane / Alat Berat / Kontak Tahanan Sangat Tinggi';
      secondaryNote = `Komponen resistif sangat dominan (|R/X| = ${rx.toFixed(2)}, θ = ${charAngle.toFixed(1)}°, |Z| = ${mag.toFixed(1)} Ω). Pola ini sangat identik dengan kasus Crane/objek konduktif bertahanan kontak tinggi.`;
      badgeColor = 'amber';
      confidence = 89;
      recommendation = 'Periksa aktivitas alat berat/crane, ROW konstruksi, atau benda asing menyentuh konduktor pada lokasi fault locator.';
    } else if (rx > 1.0 || charAngle < 45.0) {
      // Bedakan Resistif Impedansi Rendah (Binatang / Busur Singkat, |Z| < 100 Ω) vs Tinggi (Pohon, |Z| >= 100 Ω)
      if (mag < 100 && ctx.reclose !== 'trip') {
        zone = 'Zona Resistif Rendah (|Z| < 100 Ω, R > X)';
        primaryCause = 'Binatang (Ular / Kera / Burung) — Busur Resistif Rendah';
        secondaryNote = `Impedansi bersifat resistif (|R/X| = ${rx.toFixed(2)}, θ = ${charAngle.toFixed(1)}°) namun nilainya rendah (|Z| = ${mag.toFixed(1)} Ω). Pola ini konsisten dengan gangguan binatang (seperti Ular #2 & Betung 2 AR Sukses) yang memicu busur tahanan rendah di isolator/cross-arm.`;
        badgeColor = 'rose';
        confidence = ctx.reclose === 'success' ? 88 : 80;
        recommendation = 'Inspeksi visual tower/cross-arm & isolator (jejak binatang/ular/kera/burung) di sekitar titik fault locator serta cek kelengkapan perangkat anti binatang.';
      } else {
        zone = 'Zona Resistif Tinggi (|Z| ≥ 100 Ω, R > X)';
        primaryCause = 'Pohon / Tahanan Busur Tinggi';
        secondaryNote = `Resistansi lebih besar daripada reaktansi (|R/X| = ${rx.toFixed(2)}, θ = ${charAngle.toFixed(1)}°) dengan impedansi tinggi (|Z| = ${mag.toFixed(1)} Ω). Khas gangguan sentuhan vegetasi/pohon atau busur tahanan tinggi.`;
        badgeColor = 'orange';
        confidence = 84;
        recommendation = 'Lakukan inspeksi ROW / pemangkasan pohon di sekitar titik fault locator; cek potensi tumbangan atau jarak bebas kritis.';
      }
    } else if (xr >= 2.6 || charAngle >= 69.0) {
      zone = 'Zona Sangat Induktif (Low-Z Flashover)';
      primaryCause = 'Kotoran Hewan / Flashover Isolator Murni';
      secondaryNote = `Reaktansi saluran sangat dominan (|X/R| = ${xr.toFixed(2)}, θ = ${charAngle.toFixed(1)}°). Tahanan gangguan mendekati nol — khas flashover permukaan isolator akibat polutan/kotoran hewan atau tembus isolator murni.`;
      badgeColor = 'violet';
      confidence = 84;
      recommendation = 'Inspeksi visual isolator (jejak flashover / kotoran burung / kerak polutan) dan cek kondisi kawat tanah / pentanahan tower.';
    } else {
      zone = 'Zona Induktif Moderat (1.0 ≤ |X/R| < 2.6)';
      primaryCause = 'Petir (Backflashover / Shielding Failure)';
      secondaryNote = `Reaktansi lebih dominan dari resistansi (|X/R| = ${xr.toFixed(2)}, θ = ${charAngle.toFixed(1)}°). Secara listrik beririsan dengan kasus Ular/Binatang & Benang Layang-layang — validasi dengan data LDS & cuaca.`;
      badgeColor = 'sky';
      confidence = 76;
      recommendation = 'Cross-check dengan data sambaran petir VAISALA FALLS (LDS), cek nilai pentanahan CT Ring tower, dan lakukan patroli visual isolator.';
    }

    // Penyesuaian Konteks Lapangan (Opsional)
    if (ctx.weather === 'lightning' && charAngle >= 40) {
      primaryCause = 'Petir (Terkonfirmasi Cuaca/LDS)';
      confidence = Math.min(95, confidence + 14);
      secondaryNote += ' [Konteks: Hujan/Sambaran Petir LDS aktif memperkuat indikasi Petir.]';
      badgeColor = 'sky';
    } else if (ctx.weather === 'clear' && charAngle >= 45 && charAngle < 69) {
      primaryCause = 'Binatang (Ular) / Layang-layang (Cuaca Cerah)';
      confidence = Math.min(90, confidence + 8);
      secondaryNote += ' [Konteks: Cuaca cerah tanpa petir mengalihkan dugaan dari Petir ke Binatang/Layang-layang/Kotoran.]';
      badgeColor = 'rose';
    } else if (ctx.reclose === 'trip' && charAngle < 45) {
      confidence = Math.min(94, confidence + 6);
      secondaryNote += ' [Konteks: Trip permanen konsisten dengan gangguan fisik menetap (Pohon/Crane).]';
    }

    return {
      zone,
      primaryCause,
      secondaryNote,
      badgeColor,
      confidence,
      recommendation
    };
  }

  /**
   * Cari k kasus historis terdekat berdasarkan fitur impedansi & profil gangguan
   */
  function findNearestSamples(activeRes, samples, k = 3) {
    if (!samples || !samples.length) return [];
    const targetTheta = activeRes.zMetrics.charAngle;
    const targetLogZ = Math.log10(Math.max(activeRes.zMetrics.mag, 1));
    const targetI0 = activeRes.unbalance.i0_i1;

    const scored = samples.map(s => {
      const r = analyze({ mode: 'primary', va: s.va, vb: s.vb, vc: s.vc, ia: s.ia, ib: s.ib, ic: s.ic });
      const dTheta = (r.zMetrics.charAngle - targetTheta) / 90;
      const dLogZ = (Math.log10(Math.max(r.zMetrics.mag, 1)) - targetLogZ) / 3;
      const dI0 = (r.unbalance.i0_i1 - targetI0) / 100;
      const dist = Math.sqrt(dTheta * dTheta * 2.5 + dLogZ * dLogZ * 1.2 + dI0 * dI0 * 0.5);
      const similarity = Math.max(0, Math.min(100, Math.round(100 * Math.exp(-dist * 1.8))));
      return {
        sample: s,
        result: r,
        dist,
        similarity
      };
    });

    scored.sort((a, b) => a.dist - b.dist);
    return scored.slice(0, k);
  }

  return {
    fromPolar,
    toPolar,
    formatComplex,
    analyze,
    calcZMetrics,
    findNearestSamples
  };
})();
