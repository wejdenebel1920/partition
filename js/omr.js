/**
 * Moteur OMR (Optical Music Recognition) côté client sur HTML5 Canvas.
 */
(function (global) {
  const P = (global.Partitura = global.Partitura || {});
  const {
    staffOffsetToStep,
    stepToPitch,
    createNoteId,
    formatPitchFr,
    getNoteTicks,
    getMeasureCapacityTicks,
  } = P.theory;

  function computeOtsuThreshold(gray) {
    const hist = new Int32Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
    const total = gray.length;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];

    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let threshold = 160;

    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const betweenVar = wB * wF * (mB - mF) * (mB - mF);
      if (betweenVar > maxVar) {
        maxVar = betweenVar;
        threshold = t;
      }
    }
    return threshold;
  }

  function detectStaves(binary, width, height) {
    const rowCounts = new Float32Array(height);
    for (let y = 0; y < height; y++) {
      let cnt = 0;
      const offset = y * width;
      for (let x = 0; x < width; x++) cnt += binary[offset + x];
      rowCounts[y] = cnt / width;
    }

    const lineCandidates = [];
    const rowThresh = 0.24;
    let inPeak = false;
    let peakStart = 0;

    for (let y = 0; y < height; y++) {
      if (rowCounts[y] >= rowThresh && !inPeak) {
        inPeak = true;
        peakStart = y;
      } else if ((rowCounts[y] < rowThresh || y === height - 1) && inPeak) {
        inPeak = false;
        const peakEnd = y === height - 1 && rowCounts[y] >= rowThresh ? y : y - 1;
        const thickness = peakEnd - peakStart + 1;
        if (thickness <= Math.max(10, height * 0.015)) {
          lineCandidates.push({
            y: (peakStart + peakEnd) / 2,
            thickness,
            strength: rowCounts[Math.round((peakStart + peakEnd) / 2)],
          });
        }
      }
    }

    const staves = [];
    let i = 0;
    while (i + 4 < lineCandidates.length) {
      const group = lineCandidates.slice(i, i + 5);
      const gaps = [
        group[1].y - group[0].y,
        group[2].y - group[1].y,
        group[3].y - group[2].y,
        group[4].y - group[3].y,
      ];
      const avgGap = gaps.reduce((a, b) => a + b, 0) / 4;
      const minGap = Math.min(...gaps);
      const maxGap = Math.max(...gaps);

      if (avgGap >= 5 && avgGap <= 45 && maxGap - minGap <= Math.max(3.5, avgGap * 0.32)) {
        const avgThickness = group.reduce((s, l) => s + l.thickness, 0) / 5;
        const midY = Math.round(group[2].y);
        let xStart = 0;
        let xEnd = width - 1;
        for (let x = 0; x < width; x++) {
          if (binary[Math.round(group[0].y) * width + x] || binary[midY * width + x]) {
            xStart = x;
            break;
          }
        }
        for (let x = width - 1; x >= 0; x--) {
          if (binary[Math.round(group[0].y) * width + x] || binary[midY * width + x]) {
            xEnd = x;
            break;
          }
        }
        staves.push({
          lines: group.map((l) => l.y),
          yTop: group[0].y,
          yBottom: group[4].y,
          staffSpace: avgGap,
          lineThickness: avgThickness,
          xStart,
          xEnd,
        });
        i += 5;
      } else {
        i += 1;
      }
    }
    return staves;
  }

  function removeStaffLines(binary, width, height, staves) {
    const cleaned = new Uint8Array(binary);
    for (const staff of staves) {
      const maxRun = Math.max(2, Math.ceil(staff.lineThickness * 1.55));
      for (const lineY of staff.lines) {
        const yc = Math.round(lineY);
        for (let x = 0; x < width; x++) {
          let top = yc;
          let bot = yc;
          if (!cleaned[yc * width + x]) {
            if (yc > 0 && cleaned[(yc - 1) * width + x]) top = bot = yc - 1;
            else if (yc + 1 < height && cleaned[(yc + 1) * width + x]) top = bot = yc + 1;
            else continue;
          }
          while (top > 0 && cleaned[(top - 1) * width + x] && bot - top < maxRun + 3) top--;
          while (bot + 1 < height && cleaned[(bot + 1) * width + x] && bot - top < maxRun + 3) bot++;
          if (bot - top + 1 <= maxRun) {
            for (let y = top; y <= bot; y++) cleaned[y * width + x] = 0;
          }
        }
      }
    }
    return cleaned;
  }

  function detectBarlines(binaryOriginal, cleaned, width, staff) {
    const y0 = Math.max(0, Math.round(staff.yTop));
    const y4 = Math.round(staff.yBottom);
    const staffHeight = Math.max(10, y4 - y0 + 1);
    const d = staff.staffSpace;
    const scanStart = Math.min(width - 1, Math.round(staff.xStart + d * 4.5));
    const scanEnd = Math.max(scanStart, Math.round(staff.xEnd - 2));

    const candidates = [];
    for (let x = scanStart; x <= scanEnd; x++) {
      let darkCount = 0;
      for (let y = y0; y <= y4; y++) {
        if (binaryOriginal[y * width + x]) darkCount++;
      }
      if (darkCount / staffHeight >= 0.86) {
        let widePixels = 0;
        const checkLeft = Math.max(0, x - Math.round(d * 0.9));
        const checkRight = Math.min(width - 1, x + Math.round(d * 0.9));
        for (let y = y0; y <= y4; y++) {
          let rowDark = 0;
          for (let xx = checkLeft; xx <= checkRight; xx++) {
            if (cleaned[y * width + xx]) rowDark++;
          }
          if (rowDark >= d * 0.65) widePixels++;
        }
        if (widePixels < d * 0.9) candidates.push(x);
      }
    }

    const barlines = [];
    let prev = -999;
    for (const x of candidates) {
      if (x - prev > Math.max(6, d * 0.9)) {
        barlines.push(x);
        prev = x;
      }
    }
    return barlines;
  }

  function sampleBoxDensity(img, width, height, cx, cy, rx, ry) {
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(width - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(height - 1, Math.ceil(cy + ry));
    let total = 0;
    let dark = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / Math.max(1, rx);
        const dy = (y - cy) / Math.max(1, ry);
        if (dx * dx + dy * dy <= 1.0) {
          total++;
          if (img[y * width + x]) dark++;
        }
      }
    }
    return total > 0 ? dark / total : 0;
  }

  function detectStemNear(cleaned, width, height, cx, cy, d) {
    const minLen = d * 1.65;
    const searchOffsets = [
      Math.round(d * 0.55),
      Math.round(d * 0.45),
      Math.round(d * 0.65),
      -Math.round(d * 0.55),
      -Math.round(d * 0.45),
      -Math.round(d * 0.65),
    ];

    for (const dx of searchOffsets) {
      const x = Math.round(cx + dx);
      if (x < 0 || x >= width) continue;

      let up = 0;
      for (let y = Math.round(cy); y >= Math.max(0, Math.round(cy - d * 4.2)); y--) {
        if (cleaned[y * width + x] || (x > 0 && cleaned[y * width + x - 1]) || (x + 1 < width && cleaned[y * width + x + 1])) {
          up++;
        } else if (up > 2) break;
      }
      let down = 0;
      for (let y = Math.round(cy); y <= Math.min(height - 1, Math.round(cy + d * 4.2)); y++) {
        if (cleaned[y * width + x] || (x > 0 && cleaned[y * width + x - 1]) || (x + 1 < width && cleaned[y * width + x + 1])) {
          down++;
        } else if (down > 2) break;
      }

      if (up >= minLen) return { hasStem: true, stemUp: true, stemX: x, tipY: Math.round(cy - up) };
      if (down >= minLen) return { hasStem: true, stemUp: false, stemX: x, tipY: Math.round(cy + down) };
    }
    return { hasStem: false, stemUp: true, stemX: cx, tipY: cy };
  }

  function detectBeamOrFlag(cleaned, width, height, stemInfo, d) {
    if (!stemInfo.hasStem) return 0;
    const { stemX, tipY, stemUp } = stemInfo;
    const dir = stemUp ? 1 : -1;
    let beamBands = 0;
    let inBand = false;
    for (let step = 0; step <= Math.round(d * 1.4); step++) {
      const y = tipY + dir * step;
      if (y < 0 || y >= height) break;
      let horizDark = 0;
      const span = Math.round(d * 1.1);
      for (let dx = -span; dx <= span; dx++) {
        const x = stemX + dx;
        if (x >= 0 && x < width && cleaned[y * width + x]) horizDark++;
      }
      if (horizDark >= Math.max(4, d * 0.52)) {
        if (!inBand) {
          beamBands++;
          inBand = true;
        }
      } else {
        inBand = false;
      }
    }
    if (beamBands >= 2) return 2;
    if (beamBands === 1) return 1;
    return 0;
  }

  function detectNoteheadsInStaff(cleaned, binaryOriginal, width, height, staff, clefId) {
    const d = staff.staffSpace;
    const rx = d * 0.54;
    const ry = d * 0.42;

    const yMin = Math.max(Math.ceil(ry + 2), Math.round(staff.yTop - d * 2.2));
    const yMax = Math.min(height - Math.ceil(ry + 2), Math.round(staff.yBottom + d * 2.2));
    const xMin = Math.max(Math.ceil(rx + 2), Math.round(staff.xStart + d * 5.2));
    const xMax = Math.min(width - Math.ceil(rx + 2), Math.round(staff.xEnd - 2));

    const rawCandidates = [];
    const stepY = Math.max(1, Math.round(d * 0.2));
    const stepX = Math.max(1, Math.round(d * 0.25));

    for (let cy = yMin; cy <= yMax; cy += stepY) {
      for (let cx = xMin; cx <= xMax; cx += stepX) {
        const coreDensity = sampleBoxDensity(cleaned, width, height, cx, cy, rx, ry);

        if (coreDensity >= 0.56) {
          const above = sampleBoxDensity(cleaned, width, height, cx, cy - d * 0.72, rx * 0.7, ry * 0.5);
          const below = sampleBoxDensity(cleaned, width, height, cx, cy + d * 0.72, rx * 0.7, ry * 0.5);
          let horizWidth = 0;
          for (let dx = -Math.ceil(d * 0.7); dx <= Math.ceil(d * 0.7); dx++) {
            const x = cx + dx;
            if (x >= 0 && x < width && cleaned[cy * width + x]) horizWidth++;
          }
          if (horizWidth >= d * 0.72 && (above < 0.52 || below < 0.52)) {
            rawCandidates.push({ cx, cy, score: coreDensity - 0.25 * (above + below), isHollow: false });
          }
          continue;
        }

        if (coreDensity >= 0.14 && coreDensity <= 0.56) {
          const innerHole = sampleBoxDensity(cleaned, width, height, cx, cy, rx * 0.44, ry * 0.38);
          const leftWall = sampleBoxDensity(cleaned, width, height, cx - rx * 0.92, cy, rx * 0.32, ry * 0.62);
          const rightWall = sampleBoxDensity(cleaned, width, height, cx + rx * 0.92, cy, rx * 0.32, ry * 0.62);
          const topArc = sampleBoxDensity(binaryOriginal, width, height, cx, cy - ry * 0.85, rx * 0.55, ry * 0.30);
          const botArc = sampleBoxDensity(binaryOriginal, width, height, cx, cy + ry * 0.85, rx * 0.55, ry * 0.30);
          if (innerHole <= 0.24 && leftWall >= 0.32 && rightWall >= 0.32 && topArc >= 0.34 && botArc >= 0.34) {
            const wallScore = (leftWall + rightWall) * 0.5;
            const arcScore = (topArc + botArc) * 0.5;
            rawCandidates.push({ cx, cy, score: wallScore * 0.55 + arcScore * 0.45 - innerHole * 0.6, isHollow: true });
          }
        }
      }
    }

    rawCandidates.sort((a, b) => b.score - a.score);
    const selected = [];
    for (const cand of rawCandidates) {
      const tooClose = selected.some((s) => Math.abs(s.cx - cand.cx) < d * 0.85 && Math.abs(s.cy - cand.cy) < d * 0.7);
      if (!tooClose) selected.push(cand);
    }
    selected.sort((a, b) => a.cx - b.cx);

    return selected.map((cand) => {
      const offset = Math.round((staff.yBottom - cand.cy) / (d / 2));
      const step = staffOffsetToStep(clefId, offset);
      const pitch = stepToPitch(step);
      const stemInfo = detectStemNear(cleaned, width, height, cand.cx, cand.cy, d);

      let duration = 'quarter';
      if (cand.isHollow) {
        duration = stemInfo.hasStem ? 'half' : 'whole';
      } else {
        const beams = detectBeamOrFlag(cleaned, width, height, stemInfo, d);
        duration = beams >= 2 ? 'sixteenth' : beams === 1 ? 'eighth' : 'quarter';
      }

      const dotDensity = sampleBoxDensity(cleaned, width, height, cand.cx + d * 1.05, cand.cy, d * 0.22, d * 0.22);
      const dotted = dotDensity >= 0.45 && dotDensity <= 0.95;

      return {
        id: createNoteId(),
        cx: cand.cx,
        cy: cand.cy,
        offset,
        isRest: false,
        letter: pitch.letter,
        octave: pitch.octave,
        duration,
        dotted,
        accidental: null,
        isHollow: cand.isHollow,
      };
    });
  }

  function buildMeasuresFromDetections(systems, detections, timeSignature) {
    const measures = [];
    const capTicks = getMeasureCapacityTicks(timeSignature);

    for (const sys of systems) {
      const notes = detections.filter((d) => d.staffIndex === sys.staffIndex).sort((a, b) => a.cx - b.cx);
      if (sys.barlines.length >= 1) {
        const boundaries = [sys.staff.xStart, ...sys.barlines, sys.staff.xEnd + 10];
        for (let b = 0; b < boundaries.length - 1; b++) {
          const bx1 = boundaries[b];
          const bx2 = boundaries[b + 1];
          const inMeasure = notes.filter((n) => n.cx >= bx1 && n.cx < bx2);
          if (inMeasure.length > 0) {
            measures.push({
              items: inMeasure.map((n) => ({
                id: n.id,
                isRest: false,
                letter: n.letter,
                octave: n.octave,
                duration: n.duration,
                dotted: n.dotted,
                accidental: n.accidental,
              })),
            });
          }
        }
      } else {
        let current = { items: [] };
        let used = 0;
        for (const n of notes) {
          const ticks = getNoteTicks(n.duration, n.dotted);
          if (used + ticks > capTicks && current.items.length > 0) {
            measures.push(current);
            current = { items: [] };
            used = 0;
          }
          current.items.push({
            id: n.id,
            isRest: false,
            letter: n.letter,
            octave: n.octave,
            duration: n.duration,
            dotted: n.dotted,
            accidental: n.accidental,
          });
          used += ticks;
        }
        if (current.items.length > 0) measures.push(current);
      }
    }

    if (measures.length === 0) measures.push({ items: [] });
    return measures;
  }

  function analyzeSheetImage(sourceElement, options = {}) {
    const { clef = 'treble', thresholdOffset = 0, timeSignature = { beats: 4, beatType: 4 } } = options;

    const srcW = sourceElement.naturalWidth || sourceElement.width;
    const srcH = sourceElement.naturalHeight || sourceElement.height;
    const maxDim = 1500;
    const scale = srcW > maxDim ? maxDim / srcW : 1;
    const width = Math.max(100, Math.round(srcW * scale));
    const height = Math.max(100, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(sourceElement, 0, 0, width, height);

    const imgData = ctx.getImageData(0, 0, width, height);
    const rgba = imgData.data;
    const gray = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
      gray[p] = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
    }

    const baseThresh = computeOtsuThreshold(gray);
    const threshold = Math.max(30, Math.min(235, baseThresh + thresholdOffset));
    const binary = new Uint8Array(width * height);
    for (let i = 0; i < gray.length; i++) binary[i] = gray[i] < threshold ? 1 : 0;

    const staves = detectStaves(binary, width, height);
    const cleaned = removeStaffLines(binary, width, height, staves);

    const systems = [];
    const allDetections = [];

    for (let sIdx = 0; sIdx < staves.length; sIdx++) {
      const staff = staves[sIdx];
      const barlines = detectBarlines(binary, cleaned, width, staff);
      const notes = detectNoteheadsInStaff(cleaned, binary, width, height, staff, clef);

      systems.push({ staffIndex: sIdx, staff, barlines, notes });
      notes.forEach((n) => allDetections.push({ ...n, staffIndex: sIdx }));
    }

    const measures = buildMeasuresFromDetections(systems, allDetections, timeSignature);

    return {
      width,
      height,
      threshold,
      staves,
      systems,
      detections: allDetections,
      measures,
      sourceCanvas: canvas,
    };
  }

  function drawOmrOverlay(targetCanvas, analysis) {
    targetCanvas.width = analysis.width;
    targetCanvas.height = analysis.height;
    const ctx = targetCanvas.getContext('2d');
    ctx.drawImage(analysis.sourceCanvas, 0, 0);

    for (const staff of analysis.staves) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
      ctx.lineWidth = 1.5;
      for (const ly of staff.lines) {
        ctx.beginPath();
        ctx.moveTo(staff.xStart, ly);
        ctx.lineTo(staff.xEnd, ly);
        ctx.stroke();
      }
    }

    ctx.strokeStyle = 'rgba(37, 99, 235, 0.85)';
    ctx.lineWidth = 2;
    for (const sys of analysis.systems) {
      for (const bx of sys.barlines) {
        ctx.beginPath();
        ctx.moveTo(bx, sys.staff.yTop - 4);
        ctx.lineTo(bx, sys.staff.yBottom + 4);
        ctx.stroke();
      }
    }

    for (const det of analysis.detections) {
      const r = Math.max(7, (analysis.staves[det.staffIndex]?.staffSpace || 12) * 0.65);
      ctx.beginPath();
      ctx.arc(det.cx, det.cy, r, 0, Math.PI * 2);
      ctx.fillStyle = det.duration === 'half' || det.duration === 'whole' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(79, 70, 229, 0.26)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = det.duration === 'half' || det.duration === 'whole' ? '#d97706' : '#4f46e5';
      ctx.stroke();

      const label = formatPitchFr(det);
      ctx.font = 'bold 11px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#1e1b4b';
      ctx.fillText(label, det.cx - 12, det.cy - r - 4);
    }
  }

  function generateDemoSheetCanvas() {
    const w = 1100;
    const h = 420;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#fbfaf5';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(0,0,0,0.015)';
    for (let i = 0; i < 600; i++) ctx.fillRect((i * 73) % w, (i * 41) % h, 1, 1);

    ctx.fillStyle = '#141418';
    ctx.font = 'bold 28px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('Mélodie de Démonstration (Scan OMR)', w / 2, 48);

    const drawDemoSystem = (staffTopY, notesData) => {
      const d = 14;
      const x1 = 60;
      const x2 = w - 60;

      ctx.strokeStyle = '#1b1b20';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 5; i++) {
        const y = staffTopY + i * d;
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
      }

      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x1, staffTopY);
      ctx.lineTo(x1, staffTopY + 4 * d);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x2, staffTopY);
      ctx.lineTo(x2, staffTopY + 4 * d);
      ctx.stroke();

      ctx.font = 'bold 26px Georgia, serif';
      ctx.fillStyle = '#141418';
      ctx.textAlign = 'center';
      ctx.fillText('G', x1 + 26, staffTopY + 38);
      ctx.font = 'bold 24px Georgia, serif';
      ctx.fillText('4', x1 + 60, staffTopY + 24);
      ctx.fillText('4', x1 + 60, staffTopY + 50);

      const contentStart = x1 + 100;
      const measureWidth = (x2 - contentStart) / 2;

      notesData.forEach((measureNotes, mIdx) => {
        const mx = contentStart + mIdx * measureWidth;
        if (mIdx > 0) {
          ctx.strokeStyle = '#1b1b20';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mx, staffTopY);
          ctx.lineTo(mx, staffTopY + 4 * d);
          ctx.stroke();
        }

        const stepX = (measureWidth - 60) / Math.max(1, measureNotes.length);
        measureNotes.forEach((n, idx) => {
          const nx = mx + 36 + idx * stepX;
          const ny = staffTopY + 4 * d - n.offset * (d / 2);

          if (n.offset <= -2) {
            ctx.strokeStyle = '#1b1b20';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(nx - 14, ny);
            ctx.lineTo(nx + 14, ny);
            ctx.stroke();
          }

          ctx.save();
          ctx.translate(nx, ny);
          ctx.rotate(-0.28);
          ctx.beginPath();
          ctx.ellipse(0, 0, 8.2, 5.8, 0, 0, Math.PI * 2);
          if (n.type === 'half' || n.type === 'whole') {
            ctx.fillStyle = '#fbfaf5';
            ctx.fill();
            ctx.lineWidth = 2.6;
            ctx.strokeStyle = '#141418';
            ctx.stroke();
          } else {
            ctx.fillStyle = '#141418';
            ctx.fill();
          }
          ctx.restore();

          if (n.type !== 'whole') {
            const stemUp = n.offset < 4;
            const sx = nx + (stemUp ? 7.2 : -7.2);
            const tipY = ny + (stemUp ? -42 : 42);
            ctx.strokeStyle = '#141418';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sx, ny);
            ctx.lineTo(sx, tipY);
            ctx.stroke();
          }
        });
      });
    };

    drawDemoSystem(120, [
      [
        { offset: -2, type: 'quarter' },
        { offset: -1, type: 'quarter' },
        { offset: 0, type: 'quarter' },
        { offset: 1, type: 'quarter' },
      ],
      [
        { offset: 2, type: 'quarter' },
        { offset: 2, type: 'quarter' },
        { offset: 3, type: 'half' },
      ],
    ]);

    drawDemoSystem(265, [
      [
        { offset: 2, type: 'quarter' },
        { offset: 1, type: 'quarter' },
        { offset: 0, type: 'quarter' },
        { offset: -1, type: 'quarter' },
      ],
      [{ offset: -2, type: 'whole' }],
    ]);

    return canvas;
  }

  P.omr = {
    analyzeSheetImage,
    buildMeasuresFromDetections,
    drawOmrOverlay,
    generateDemoSheetCanvas,
  };
})(window);
