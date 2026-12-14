// ============================================================================
// Modul OCR Foto Rekaman DFR / COMTRADE / Relai (100% Client-Side Browser)
// Menggunakan Tesseract.js v5 + Canvas Preprocessing (3x Upscale & Color-Aware)
// Mendukung: Upload File, Drag & Drop, Ctrl+V Paste, Auto-Crop & Drag-Crop
// ============================================================================

window.DfrOcr = (function () {
  let loadedImg = null;
  let cropRect = { x: 0.61, y: 0.03, w: 0.28, h: 0.70 }; // Default preset tabel kanan WaveView/NARI
  let isDragging = false;
  let dragStart = null;
  let lastParsed = null;

  function $(id) { return document.getElementById(id); }

  function init() {
    const modal = $('ocr-modal');
    if (!modal) return;

    $('btn-open-ocr').addEventListener('click', () => {
      modal.classList.remove('hidden');
    });
    $('btn-close-ocr').addEventListener('click', () => {
      modal.classList.add('hidden');
    });

    // File input
    $('ocr-file-input').addEventListener('change', e => {
      if (e.target.files && e.target.files[0]) loadImageFile(e.target.files[0]);
    });

    // Drag & Drop zone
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

    // Global Ctrl+V Paste image saat modal terbuka (atau langsung buka modal saat paste gambar)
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

    // Crop presets
    $('ocr-crop-preset').addEventListener('change', e => {
      const val = e.target.value;
      if (val === 'dfr-right') cropRect = { x: 0.61, y: 0.03, w: 0.28, h: 0.70 };
      else if (val === 'full') cropRect = { x: 0, y: 0, w: 1, h: 1 };
      else if (val === 'left') cropRect = { x: 0, y: 0, w: 0.55, h: 1 };
      else if (val === 'center') cropRect = { x: 0.2, y: 0.05, w: 0.6, h: 0.85 };
      drawPreviewCanvas();
    });

    // Interactive drag-to-crop on preview canvas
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
  }

  function loadImageFile(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      loadedImg = img;
      // Auto-select crop preset based on aspect ratio:
      // Wide DFR screenshot (ratio > 1.75) -> default right table; square/cropped table -> full image
      const ratio = img.width / Math.max(img.height, 1);
      if (ratio >= 1.75) {
        cropRect = { x: 0.61, y: 0.03, w: 0.28, h: 0.70 };
        $('ocr-crop-preset').value = 'dfr-right';
      } else {
        cropRect = { x: 0, y: 0, w: 1, h: 1 };
        $('ocr-crop-preset').value = 'full';
      }
      $('ocr-workspace').classList.remove('hidden');
      $('ocr-status').textContent = `Gambar dimuat (${img.width}×${img.height} px). Area kotak biru adalah zona baca OCR — geser/seret pada gambar jika ingin ubah area, lalu klik "Baca Angka (OCR)".`;
      drawPreviewCanvas();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  function drawPreviewCanvas() {
    const canvas = $('ocr-preview-canvas');
    if (!canvas || !loadedImg) return;
    const maxW = 760;
    const scale = Math.min(1, maxW / loadedImg.width);
    canvas.width = Math.round(loadedImg.width * scale);
    canvas.height = Math.round(loadedImg.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(loadedImg, 0, 0, canvas.width, canvas.height);

    // Dim outside crop area
    const rx = cropRect.x * canvas.width;
    const ry = cropRect.y * canvas.height;
    const rw = cropRect.w * canvas.width;
    const rh = cropRect.h * canvas.height;

    ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
    ctx.fillRect(0, 0, canvas.width, ry);
    ctx.fillRect(0, ry + rh, canvas.width, canvas.height - (ry + rh));
    ctx.fillRect(0, ry, rx, rh);
    ctx.fillRect(rx + rw, ry, canvas.width - (rx + rw), rh);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(rx, ry, rw, rh);
  }

  /**
   * Preprocessing canvas: crop + upscale 3x + color-aware contrast enhancement
   * (Membuat label warna magenta 'ua/ub/uc' & biru 'ia/ib/ic' menjadi hitam tajam di atas putih)
   */
  function buildPreprocessedCanvas() {
    const sx = Math.round(cropRect.x * loadedImg.width);
    const sy = Math.round(cropRect.y * loadedImg.height);
    const sw = Math.max(20, Math.round(cropRect.w * loadedImg.width));
    const sh = Math.max(20, Math.round(cropRect.h * loadedImg.height));

    // Target tinggi optimal ~1200-1800px agar font kecil DFR terbaca presisi
    const scale = Math.min(4, Math.max(2, Math.round(1400 / Math.max(sh, 1))));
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
      // Gunakan min(R,G,B) dicampur luminance agar teks berwarna (magenta/biru/merah) tetap gelap
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const minCh = Math.min(r, g, b);
      let v = 0.55 * lum + 0.45 * minCh;
      // Stretch contrast
      v = (v - 115) * 1.9 + 128;
      v = v < 0 ? 0 : (v > 255 ? 255 : v);
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
    return out;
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
    btn.textContent = '⏳ Membaca foto...';
    $('ocr-status').textContent = 'Memproses gambar & memuat mesin OCR browser...';

    try {
      const preCanvas = buildPreprocessedCanvas();
      const result = await Tesseract.recognize(preCanvas, 'eng', {
        logger: m => {
          if (m.status === 'recognizing text') {
            $('ocr-status').textContent = `Membaca teks tabel DFR: ${Math.round((m.progress || 0) * 100)}%`;
          }
        }
      });

      const rawText = (result && result.data && result.data.text) ? result.data.text : '';
      $('ocr-raw-text').value = rawText;

      const parsed = parseDfrText(rawText);
      lastParsed = parsed;
      fillReviewInputs(parsed);

      const foundCount = ['va', 'vb', 'vc', 'ia', 'ib', 'ic'].filter(k => parsed[k] && parsed[k][0] !== null).length;
      $('ocr-result-box').classList.remove('hidden');
      $('ocr-status').textContent = foundCount >= 4
        ? `Berhasil mengekstrak ${foundCount}/6 kanal (${parsed.detectedMode === 'secondary' ? 'Terdeteksi Mode Sekunder' : 'Terdeteksi Mode Primer'}). Periksa angka di bawah lalu klik "Terapkan ke Kalkulator".`
        : `Terdeteksi ${foundCount}/6 kanal. Jika kurang akurat, seret kotak biru tepat ke kolom Title–RMS–Phase lalu klik "Baca Angka (OCR)" lagi, atau koreksi langsung di tabel bawah.`;
    } catch (err) {
      console.error(err);
      $('ocr-status').textContent = 'Gagal menjalankan OCR: ' + (err.message || err);
    } finally {
      btn.disabled = false;
      btn.textContent = '🔍 Baca Angka (OCR)';
    }
  }

  /**
   * Parser fleksibel untuk tabel DFR (WaveView / NARI / SIGRA / WaveWin / Micom / Excel)
   * Contoh baris: "ua   56,189   -81,559   345,687°   78,607 ..."
   */
  function parseDfrText(text) {
    const out = {
      va: [null, null], vb: [null, null], vc: [null, null],
      ia: [null, null], ib: [null, null], ic: [null, null],
      detectedMode: 'primary'
    };

    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const labelPatterns = [
      { key: 'va', re: /^(?:u|v)[\s._-]*(?:a|r|l1|1)\b/i },
      { key: 'vb', re: /^(?:u|v)[\s._-]*(?:b|s|l2|2)\b/i },
      { key: 'vc', re: /^(?:u|v)[\s._-]*(?:c|t|l3|3)\b/i },
      { key: 'ia', re: /^i[\s._-]*(?:a|r|l1|1)\b/i },
      { key: 'ib', re: /^i[\s._-]*(?:b|s|l2|2)\b/i },
      { key: 'ic', re: /^i[\s._-]*(?:c|t|l3|3)\b/i }
    ];

    // Normalisasi token angka (koma desimal -> titik, bersihkan simbol derajat)
    const numTokenRe = /-?\d+(?:[.,]\d+)?[°*ºo]?/g;

    for (const rawLine of lines) {
      // Bersihkan karakter pembatas tabel OCR (| [ ] ;)
      const line = rawLine.replace(/[|\[\]{};]/g, ' ').replace(/\s+/g, ' ').trim();
      // Abaikan baris residual 3u0 / 3i0 / usyn
      if (/^(?:3u0|3i0|u0|i0|usyn|vn|in|un)/i.test(line)) continue;

      let matchedKey = null;
      let rest = line;
      for (const lp of labelPatterns) {
        const m = line.match(lp.re);
        if (m) {
          matchedKey = lp.key;
          rest = line.slice(m[0].length).trim();
          break;
        }
      }
      if (!matchedKey) continue;
      if (out[matchedKey][0] !== null) continue; // sudah terisi

      const tokens = rest.match(numTokenRe) || [];
      if (!tokens.length) continue;

      const parseNum = tok => {
        const clean = tok.replace(/[°*ºo]/g, '').replace(',', '.');
        const n = parseFloat(clean);
        return isNaN(n) ? null : n;
      };

      const rms = parseNum(tokens[0]);
      let phase = null;

      // Prioritas 1: token yang punya simbol derajat (° * º)
      const degTok = tokens.slice(1).find(t => /[°*º]/.test(t));
      if (degTok) {
        phase = parseNum(degTok);
      } else if (tokens.length >= 3) {
        // Format DFR standar: [0]=RMS, [1]=InstPeak, [2]=Phase
        phase = parseNum(tokens[2]);
      } else if (tokens.length === 2) {
        // Format ringkas: [0]=RMS, [1]=Phase
        phase = parseNum(tokens[1]);
      }

      if (rms !== null) {
        out[matchedKey] = [Math.abs(rms), phase !== null ? phase : 0];
      }
    }

    // Auto-deteksi Primer vs Sekunder dari besaran tegangan
    const vMags = [out.va[0], out.vb[0], out.vc[0]].filter(v => v !== null && v > 0);
    if (vMags.length && Math.max(...vMags) < 500) {
      out.detectedMode = 'secondary';
    } else if (/secondary/i.test(text)) {
      out.detectedMode = 'secondary';
    }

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
  return { parseDfrText };
})();
