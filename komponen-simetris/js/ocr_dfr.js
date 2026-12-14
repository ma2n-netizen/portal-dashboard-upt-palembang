// ============================================================================
// Modul OCR Foto Rekaman DFR / COMTRADE / Relai (100% Client-Side Browser)
// Rev 03.2 — Fokus Kolom Title, RMS & Phase (Column-Anchored Bounding Box OCR)
// Menggunakan Tesseract.js v5 (PSM 6) + 3x Upscale & Color-Aware Contrast
// ============================================================================

window.DfrOcr = (function () {
  let loadedImg = null;
  // Default fokus ke Title + RMS + InstPeak + Phase pada screenshot DFR melebar
  let cropRect = { x: 0.62, y: 0.03, w: 0.17, h: 0.70 };
  let isDragging = false;
  let dragStart = null;
  let lastWords = [];
  let lastRawText = '';

  function $(id) { return document.getElementById(id); }

  function init() {
    const modal = $('ocr-modal');
    if (!modal) return;

    $('btn-open-ocr').addEventListener('click', () => modal.classList.remove('hidden'));
    $('btn-close-ocr').addEventListener('click', () => modal.classList.add('hidden'));

    $('ocr-file-input').addEventListener('change', e => {
      if (e.target.files && e.target.files[0]) loadImageFile(e.target.files[0]);
    });

    const dropZone = $('ocr-drop-zone');
    dropZone.addEventListener('dragover', e => {
      e.preventDefault();
      dropZone.classList.add('border-sky-400', 'bg-sky-500/10');
    });
    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('border-sky-400', 'bg-sky-500/10');
    });
    dropZone.addEventListener('drop', e => {
      e.preventDefault();
      dropZone.classList.remove('border-sky-400', 'bg-sky-500/10');
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file && file.type.startsWith('image/')) loadImageFile(file);
    });

    // Global Ctrl+V paste gambar langsung
    document.addEventListener('paste', e => {
      const items = (e.clipboardData || {}).items || [];
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            modal.classList.remove('hidden');
            loadImageFile(blob);
            break;
          }
        }
      }
    });

    // Preset crop fokus RMS & Phase
    $('ocr-crop-preset').addEventListener('change', e => {
      const val = e.target.value;
      if (val === 'dfr-right') cropRect = { x: 0.62, y: 0.03, w: 0.17, h: 0.70 };
      else if (val === 'table-rms-phase') cropRect = { x: 0.0, y: 0.0, w: 0.58, h: 0.96 };
      else if (val === 'full') cropRect = { x: 0, y: 0, w: 1, h: 1 };
      else if (val === 'left') cropRect = { x: 0, y: 0, w: 0.55, h: 1 };
      else if (val === 'center') cropRect = { x: 0.2, y: 0.05, w: 0.6, h: 0.85 };
      drawPreviewCanvas();
    });

    // Drag-to-crop interaktif pada canvas preview
    const canvas = $('ocr-preview-canvas');
    const getRelPos = evt => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (evt.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (evt.clientY - rect.top) / rect.height))
      };
    };
    canvas.addEventListener('mousedown', e => {
      if (!loadedImg) return;
      isDragging = true;
      dragStart = getRelPos(e);
    });
    window.addEventListener('mousemove', e => {
      if (!isDragging || !dragStart) return;
      const cur = getRelPos(e);
      cropRect = {
        x: Math.min(dragStart.x, cur.x),
        y: Math.min(dragStart.y, cur.y),
        w: Math.max(0.05, Math.abs(cur.x - dragStart.x)),
        h: Math.max(0.05, Math.abs(cur.y - dragStart.y))
      };
      $('ocr-crop-preset').value = 'custom';
      drawPreviewCanvas();
    });
    window.addEventListener('mouseup', () => { isDragging = false; });

    $('btn-run-ocr').addEventListener('click', runOcr);
    $('btn-apply-ocr').addEventListener('click', applyParsedToCalculator);
    const chkTh = $('ocr-rms-thousands');
    if (chkTh) {
      chkTh.addEventListener('change', () => {
        if (lastWords.length || lastRawText) {
          const parsed = parseByColumns(lastWords, lastRawText, chkTh.checked);
          fillReviewInputs(parsed);
        }
      });
    }
  }

  function loadImageFile(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      loadedImg = img;
      const ratio = img.width / Math.max(img.height, 1);
      if (ratio >= 1.75) {
        // Screenshot DFR layar penuh (kiri waveform, kanan tabel) -> fokus kolom Title..Phase
        cropRect = { x: 0.62, y: 0.03, w: 0.17, h: 0.70 };
        $('ocr-crop-preset').value = 'dfr-right';
      } else if (ratio >= 0.70 && ratio <= 1.25) {
        // Potongan tabel 7 kolom (Title | RMS | InstPeak | Phase | InstVal | RefVal | MaxP) -> fokus 58% kiri (Title..Phase)
        cropRect = { x: 0.0, y: 0.0, w: 0.58, h: 0.96 };
        $('ocr-crop-preset').value = 'table-rms-phase';
      } else {
        cropRect = { x: 0, y: 0, w: 1, h: 1 };
        $('ocr-crop-preset').value = 'full';
      }
      $('ocr-workspace').classList.remove('hidden');
      $('ocr-status').textContent = `Gambar dimuat (${img.width}×${img.height} px). Kotak biru otomatis fokus ke kolom Title–RMS–Phase. Klik "Baca Angka (OCR)" atau seret kotak jika perlu penyesuaian.`;
      drawPreviewCanvas();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  function drawPreviewCanvas() {
    const canvas = $('ocr-preview-canvas');
    if (!canvas || !loadedImg) return;
    // Gunakan resolusi tinggi (hingga resolusi asli gambar / 1600px) agar preview tidak kabur
    const maxW = Math.min(loadedImg.width, 1600);
    const scale = maxW / loadedImg.width;
    canvas.width = Math.round(loadedImg.width * scale);
    canvas.height = Math.round(loadedImg.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(loadedImg, 0, 0, canvas.width, canvas.height);

    const rx = cropRect.x * canvas.width;
    const ry = cropRect.y * canvas.height;
    const rw = cropRect.w * canvas.width;
    const rh = cropRect.h * canvas.height;

    ctx.fillStyle = 'rgba(2, 6, 23, 0.50)';
    ctx.fillRect(0, 0, canvas.width, ry);
    ctx.fillRect(0, ry + rh, canvas.width, canvas.height - (ry + rh));
    ctx.fillRect(0, ry, rx, rh);
    ctx.fillRect(rx + rw, ry, canvas.width - (rx + rw), rh);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = Math.max(2.5, canvas.width / 350);
    ctx.strokeRect(rx, ry, rw, rh);
  }

  /**
   * Preprocessing canvas lembut & tajam (4x upscale) agar stroke tipis angka 6, 7, 8 tidak putus
   */
  function buildPreprocessedCanvas() {
    const sx = Math.round(cropRect.x * loadedImg.width);
    const sy = Math.round(cropRect.y * loadedImg.height);
    const sw = Math.max(20, Math.round(cropRect.w * loadedImg.width));
    const sh = Math.max(20, Math.round(cropRect.h * loadedImg.height));

    // Upscale 3x-4x agar tinggi huruf font DFR ~36-48 px (zona optimal Tesseract LSTM)
    const scale = Math.min(4, Math.max(3, Math.round(1800 / Math.max(sh, 1))));
    const out = document.createElement('canvas');
    out.width = sw * scale;
    out.height = sh * scale;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(loadedImg, sx, sy, sw, sh, 0, 0, out.width, out.height);

    const imgData = ctx.getImageData(0, 0, out.width, out.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const minCh = Math.min(r, g, b);
      // Gabungan lembut agar teks magenta/biru tetap terbaca tanpa memotong anti-aliasing tipis
      let v = 0.65 * lum + 0.35 * minCh;
      // Kontras moderat (1.35x, bukan 2.0x) agar digit '6' dan '7' tidak patah
      v = (v - 135) * 1.35 + 135;
      if (v > 225) v = 255; // bersihkan latar abu-abu muda jadi putih bersih
      v = v < 0 ? 0 : (v > 255 ? 255 : v);
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
    return out;
  }

  /**
   * Potong 1 sel angka dari preCanvas dengan margin putih bersih untuk Pass-2 OCR (PSM 7)
   */
  function cropCellCanvas(preCanvas, bbox) {
    const padX = 18, padY = 12, border = 18;
    const x0 = Math.max(0, Math.floor(bbox.x0 - padX));
    const y0 = Math.max(0, Math.floor(bbox.y0 - padY));
    const x1 = Math.min(preCanvas.width, Math.ceil(bbox.x1 + padX));
    const y1 = Math.min(preCanvas.height, Math.ceil(bbox.y1 + padY));
    const w = Math.max(10, x1 - x0);
    const h = Math.max(10, y1 - y0);

    const cell = document.createElement('canvas');
    cell.width = w + border * 2;
    cell.height = h + border * 2;
    const ctx = cell.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cell.width, cell.height);
    ctx.drawImage(preCanvas, x0, y0, w, h, border, border, w, h);
    return cell;
  }

  async function runOcr() {
    if (!loadedImg) {
      alert('Silakan pilih atau tempel (Ctrl+V) foto terlebih dahulu.');
      return;
    }
    if (typeof Tesseract === 'undefined') {
      alert('Library OCR (Tesseract.js) gagal dimuat. Pastikan perangkat terhubung ke internet.');
      return;
    }

    const btn = $('btn-run-ocr');
    btn.disabled = true;
    btn.textContent = '⏳ Membaca RMS & Phase...';
    $('ocr-status').textContent = 'Tahap 1/2: Mendeteksi struktur kolom Title, RMS & Phase...';

    try {
      const preCanvas = buildPreprocessedCanvas();
      const worker = await Tesseract.createWorker('eng', 1, {
        logger: m => {
          if (m.status === 'recognizing text') {
            $('ocr-status').textContent = `Tahap 1/2: Membaca tabel DFR (${Math.round((m.progress || 0) * 100)}%)...`;
          }
        }
      });
      await worker.setParameters({
        tessedit_pageseg_mode: '6'
      });
      const result = await worker.recognize(preCanvas);

      const rawText = (result && result.data && result.data.text) ? result.data.text : '';
      const words = (result && result.data && result.data.words) ? result.data.words : [];
      lastWords = words;
      lastRawText = rawText;
      $('ocr-raw-text').value = rawText;

      const rmsAsThousands = $('ocr-rms-thousands') ? $('ocr-rms-thousands').checked : true;
      const parsed = parseByColumns(words, rawText, rmsAsThousands);

      // Tahap 2/2: Re-read khusus sel angka RMS & Phase dengan PSM 7 + Whitelist Digit
      if (parsed.cellBoxes && Object.keys(parsed.cellBoxes).length > 0) {
        $('ocr-status').textContent = 'Tahap 2/2: Memverifikasi presisi digit RMS & Phase per sel...';
        await worker.setParameters({
          tessedit_pageseg_mode: '7',
          tessedit_char_whitelist: '0123456789.,-°*'
        });
        for (const [k, boxes] of Object.entries(parsed.cellBoxes)) {
          if (boxes.rmsBox) {
            const cRms = cropCellCanvas(preCanvas, boxes.rmsBox);
            const r2 = await worker.recognize(cRms);
            const txt2 = (r2 && r2.data && r2.data.text) ? r2.data.text.trim() : '';
            const v2 = parseRmsToken(txt2, rmsAsThousands);
            if (v2 !== null) parsed[k][0] = v2;
          }
          if (boxes.phBox) {
            const cPh = cropCellCanvas(preCanvas, boxes.phBox);
            const r2 = await worker.recognize(cPh);
            const txt2 = (r2 && r2.data && r2.data.text) ? r2.data.text.trim() : '';
            const p2 = parsePhaseToken(txt2);
            if (p2 !== null) parsed[k][1] = p2;
          }
        }
      }
      await worker.terminate();

      // Re-evaluasi mode primer/sekunder setelah Pass 2
      const vMags = [parsed.va[0], parsed.vb[0], parsed.vc[0]].filter(v => v !== null && v > 0);
      if (vMags.length && Math.max(...vMags) < 500) parsed.detectedMode = 'secondary';
      else if (vMags.length && Math.max(...vMags) >= 1000) parsed.detectedMode = 'primary';

      fillReviewInputs(parsed);

      const foundCount = ['va', 'vb', 'vc', 'ia', 'ib', 'ic'].filter(k => parsed[k] && parsed[k][0] !== null).length;
      const colInfo = parsed.usedColumnAnchor ? ' (Pass-2 Cell Digit OCR aktif)' : '';
      let warn = '';
      if (vMags.length === 3) {
        const vmax = Math.max(...vMags);
        const lowPhases = ['va', 'vb', 'vc'].filter(k => parsed[k][0] > 0 && parsed[k][0] < vmax * 0.25);
        if (lowPhases.length >= 2) {
          warn = ` ⚠️ Periksa ${lowPhases.join(', ').toUpperCase()}: ada indikasi digit terlewat dibanding fasa lain.`;
        }
      }
      $('ocr-result-box').classList.remove('hidden');
      $('ocr-status').textContent = foundCount >= 4
        ? `Berhasil mengekstrak ${foundCount}/6 kanal${colInfo} — ${parsed.detectedMode === 'secondary' ? 'Mode Sekunder' : 'Mode Primer'}.${warn} Cek angka lalu klik "Terapkan ke Kalkulator".`
        : `Terdeteksi ${foundCount}/6 kanal${colInfo}. Seret kotak biru tepat mencakup kolom Title s/d Phase lalu klik "Baca Angka (OCR)" lagi, atau lengkapi langsung di bawah.`;
    } catch (err) {
      console.error(err);
      $('ocr-status').textContent = 'Gagal menjalankan OCR: ' + (err.message || err);
    } finally {
      btn.disabled = false;
      btn.textContent = '🔍 Baca Angka (OCR)';
    }
  }

  function matchChannelLabel(rawWord) {
    const w = rawWord.replace(/[|\[\]{}:;.,]/g, '').trim().toLowerCase();
    if (!w || /^(?:3u0|3i0|3i0adj|u0|i0|usyn|vn|in|un|title|rms|phase|instpeak)/.test(w)) return null;
    if (/^(?:ua|va|ul1|u_a|v_a|ur|vr)$/.test(w)) return 'va';
    if (/^(?:ub|vb|ul2|u_b|v_b|us|vs)$/.test(w)) return 'vb';
    if (/^(?:uc|vc|ul3|u_c|v_c|ut|vt)$/.test(w)) return 'vc';
    // Toleransi OCR salah baca 'i' sebagai '1' atau 'l' (1a, la -> ia)
    if (/^(?:ia|1a|la|il1|i_a|ir)$/.test(w)) return 'ia';
    if (/^(?:ib|1b|lb|il2|i_b|is)$/.test(w)) return 'ib';
    if (/^(?:ic|1c|lc|il3|i_c|it)$/.test(w)) return 'ic';
    return null;
  }

  // Parsing angka untuk SUDUT (Phase): koma/titik SELALU desimal (bukan ribuan)
  function parsePhaseToken(tok) {
    if (!tok) return null;
    const clean = tok.replace(/[°*ºo'’`|\[\]]/g, '').replace(',', '.').trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(clean)) return null;
    const n = parseFloat(clean);
    return isNaN(n) ? null : n;
  }

  // Parsing angka untuk TEGANGAN & ARUS (RMS):
  // Jika rmsAsThousands = true, koma/titik dengan 1-3 digit di depan & 3 digit di belakang adalah ribuan (×1000)
  // Contoh: "56,189" -> 56189, "7,315" -> 7315, "0,261" -> 261, "1,270" -> 1270
  // Namun bila sudah >= 4 digit di depan titik/koma (mis. WaveWin Primary "76451.209"), tetap desimal!
  function parseRmsToken(tok, rmsAsThousands = true) {
    if (!tok) return null;
    const clean = tok.replace(/[°*ºo'’`|\[\]]/g, '').trim();
    if (!/^-?\d+(?:[.,]\d+)?$/.test(clean)) return null;
    if (rmsAsThousands && /^-?\d{1,3}[.,]\d{3}$/.test(clean)) {
      const noSep = clean.replace(/[.,]/g, '');
      const n = parseFloat(noSep);
      return isNaN(n) ? null : Math.abs(n);
    }
    const n = parseFloat(clean.replace(',', '.'));
    return isNaN(n) ? null : Math.abs(n);
  }

  /**
   * Parser Berbasis Posisi Kolom Header (Title, RMS, Phase) dari bounding box Tesseract.
   * Secara otomatis mengabaikan kolom InstPeak, InstVal, RefVal, dan MaxP!
   */
  function parseByColumns(words, rawText, rmsAsThousands = true) {
    const out = {
      va: [null, null], vb: [null, null], vc: [null, null],
      ia: [null, null], ib: [null, null], ic: [null, null],
      detectedMode: 'primary',
      usedColumnAnchor: false,
      cellBoxes: {}
    };

    if (words && words.length > 0) {
      // 1. Kelompokkan word ke baris horizontal berdasarkan y-center
      const sorted = words
        .filter(w => w.text && w.text.trim() && w.bbox)
        .map(w => ({
          text: w.text.trim(),
          xc: (w.bbox.x0 + w.bbox.x1) / 2,
          yc: (w.bbox.y0 + w.bbox.y1) / 2,
          h: Math.max(8, w.bbox.y1 - w.bbox.y0),
          bbox: w.bbox
        }))
        .sort((a, b) => a.yc - b.yc);

      const rows = [];
      for (const w of sorted) {
        let placed = false;
        for (const r of rows) {
          if (Math.abs(w.yc - r.yc) <= Math.max(12, r.avgH * 0.75)) {
            r.words.push(w);
            r.yc = (r.yc * (r.words.length - 1) + w.yc) / r.words.length;
            placed = true;
            break;
          }
        }
        if (!placed) rows.push({ yc: w.yc, avgH: w.h, words: [w] });
      }
      rows.forEach(r => r.words.sort((a, b) => a.xc - b.xc));

      // 2. Cari koordinat X header "RMS" dan "Phase"
      let xRMS = null, xPhase = null, headerY = -1;
      for (const r of rows.slice(0, 4)) {
        for (const w of r.words) {
          const t = w.text.toLowerCase().replace(/[^a-z]/g, '');
          if (t === 'rms' || t === 'mag' || t === 'magnitude') { xRMS = w.xc; headerY = r.yc; }
          if (t === 'phase' || t === 'phasa' || t === 'angle' || t === 'sudut') { xPhase = w.xc; headerY = r.yc; }
        }
        if (xRMS !== null && xPhase !== null) break;
      }

      if (xRMS !== null && xPhase !== null) {
        out.usedColumnAnchor = true;
        const colTol = Math.max(45, Math.abs(xPhase - xRMS) * 0.42);

        for (const r of rows) {
          if (r.yc <= headerY + 4) continue;
          // Cek label kanal di bagian kiri (sebelum kolom RMS)
          let key = null;
          for (const w of r.words) {
            if (w.xc < xRMS - 10) {
              const k = matchChannelLabel(w.text);
              if (k) { key = k; break; }
            }
          }
          if (!key || out[key][0] !== null) continue;

          // Ambil angka terdekat dengan xRMS dan terdekat dengan xPhase (beserta bbox untuk Pass-2)
          let bestRms = null, bestRmsDist = colTol, bestRmsBox = null;
          let bestPh = null, bestPhDist = colTol, bestPhBox = null;

          for (const w of r.words) {
            const dRms = Math.abs(w.xc - xRMS);
            const dPh = Math.abs(w.xc - xPhase);
            if (dRms < bestRmsDist) {
              const valRms = parseRmsToken(w.text, rmsAsThousands);
              if (valRms !== null) { bestRmsDist = dRms; bestRms = valRms; bestRmsBox = w.bbox; }
            }
            if (dPh < bestPhDist) {
              const valPh = parsePhaseToken(w.text);
              if (valPh !== null) { bestPhDist = dPh; bestPh = valPh; bestPhBox = w.bbox; }
            }
          }

          if (bestRms !== null) {
            out[key] = [bestRms, bestPh !== null ? bestPh : 0];
            out.cellBoxes[key] = { rmsBox: bestRmsBox, phBox: bestPhBox };
          }
        }
      }
    }

    // 3. Lengkapi kanal yang belum ketemu menggunakan parser teks baris
    const textFallback = parseDfrText(rawText, rmsAsThousands);
    ['va', 'vb', 'vc', 'ia', 'ib', 'ic'].forEach(k => {
      if (out[k][0] === null && textFallback[k][0] !== null) {
        out[k] = textFallback[k];
      }
    });

    // Auto-deteksi Primer vs Sekunder
    const vMags = [out.va[0], out.vb[0], out.vc[0]].filter(v => v !== null && v > 0);
    if (vMags.length && Math.max(...vMags) < 500) {
      out.detectedMode = 'secondary';
    } else if (vMags.length && Math.max(...vMags) >= 1000) {
      out.detectedMode = 'primary';
    } else if (/secondary/i.test(rawText)) {
      out.detectedMode = 'secondary';
    }

    return out;
  }

  /**
   * Parser Teks Baris (Fallback jika header RMS/Phase tidak ikut terpotong di foto)
   */
  function parseDfrText(text, rmsAsThousands = true) {
    const out = {
      va: [null, null], vb: [null, null], vc: [null, null],
      ia: [null, null], ib: [null, null], ic: [null, null],
      detectedMode: 'primary'
    };

    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const numTokenRe = /-?\d+(?:[.,]\d+)?[°*ºo'’`]?/g;

    for (const rawLine of lines) {
      const line = rawLine.replace(/[|\[\]{};]/g, ' ').replace(/\s+/g, ' ').trim();
      const parts = line.split(' ');
      if (!parts.length) continue;

      const matchedKey = matchChannelLabel(parts[0]);
      if (!matchedKey || out[matchedKey][0] !== null) continue;

      const rest = parts.slice(1).join(' ');
      const tokens = rest.match(numTokenRe) || [];
      if (!tokens.length) continue;

      const rms = parseRmsToken(tokens[0], rmsAsThousands);
      let phase = null;

      // Prioritas 1: token yang memiliki tanda derajat (° * º ' `)
      const degTok = tokens.slice(1).find(t => /[°*º'’`]/.test(t));
      if (degTok) {
        phase = parsePhaseToken(degTok);
      } else if (tokens.length >= 3) {
        // Format DFR: [0]=RMS, [1]=InstPeak (skip), [2]=Phase
        phase = parsePhaseToken(tokens[2]);
      } else if (tokens.length === 2) {
        // Format 2 kolom: [0]=RMS, [1]=Phase
        phase = parsePhaseToken(tokens[1]);
      }

      if (rms !== null) {
        out[matchedKey] = [rms, phase !== null ? phase : 0];
      }
    }

    const vMags = [out.va[0], out.vb[0], out.vc[0]].filter(v => v !== null && v > 0);
    if (vMags.length && Math.max(...vMags) < 500) out.detectedMode = 'secondary';
    else if (vMags.length && Math.max(...vMags) >= 1000) out.detectedMode = 'primary';
    else if (/secondary/i.test(text)) out.detectedMode = 'secondary';

    return out;
  }

  function fillReviewInputs(p) {
    ['va', 'vb', 'vc', 'ia', 'ib', 'ic'].forEach(k => {
      $(`ocr-${k}-mag`).value = p[k][0] !== null ? p[k][0] : '';
      $(`ocr-${k}-ang`).value = p[k][1] !== null ? p[k][1] : '';
    });
    $('ocr-detected-mode').value = p.detectedMode || 'primary';
  }

  function applyParsedToCalculator() {
    const mode = $('ocr-detected-mode').value;
    if (window._applyOcrData) {
      window._applyOcrData({
        mode,
        va: [parseFloat($('ocr-va-mag').value) || 0, parseFloat($('ocr-va-ang').value) || 0],
        vb: [parseFloat($('ocr-vb-mag').value) || 0, parseFloat($('ocr-vb-ang').value) || 0],
        vc: [parseFloat($('ocr-vc-mag').value) || 0, parseFloat($('ocr-vc-ang').value) || 0],
        ia: [parseFloat($('ocr-ia-mag').value) || 0, parseFloat($('ocr-ia-ang').value) || 0],
        ib: [parseFloat($('ocr-ib-mag').value) || 0, parseFloat($('ocr-ib-ang').value) || 0],
        ic: [parseFloat($('ocr-ic-mag').value) || 0, parseFloat($('ocr-ic-ang').value) || 0]
      });
    }
    $('ocr-modal').classList.add('hidden');
  }

  document.addEventListener('DOMContentLoaded', init);
  return { parseDfrText, parseByColumns };
})();
