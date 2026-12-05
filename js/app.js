/**
 * Contrôleur principal de Partitura Studio (Éditeur interactif, Audio, Export, Studio OMR).
 */
(function (global) {
  const {
    theory,
    engraver,
    omr,
    audio,
  } = global.Partitura;

  const STORAGE_KEY = 'partitura_studio_score_v1';

  const state = {
    score: cloneDeep(theory.SAMPLE_SCORES.clairDeLaLune),
    selected: null, // { measureIndex, itemIndex }
    playing: null,  // { measureIndex, itemIndex }
    ghost: null,    // { measureIndex, offset, duration, dotted, accidental, isRest }
    activeDuration: 'quarter',
    activeDotted: false,
    activeRest: false,
    activeAccidental: null, // '#', 'b', 'n', or null
    pianoOctave: 4,
    metronome: false,
    undoStack: [],
    redoStack: [],
    layout: null,
    // État OMR
    omrSourceImage: null,
    omrAnalysis: null,
  };

  const player = new audio.ScoreAudioPlayer();

  // Références DOM
  const dom = {};

  function cloneDeep(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function initDom() {
    dom.scoreSvg = document.getElementById('score-svg');
    dom.inputTitle = document.getElementById('input-title');
    dom.inputComposer = document.getElementById('input-composer');
    dom.inputTempo = document.getElementById('input-tempo');
    dom.btnPlay = document.getElementById('btn-play');
    dom.playLabel = document.getElementById('play-label');
    dom.btnMetronome = document.getElementById('btn-metronome');
    dom.btnUndo = document.getElementById('btn-undo');
    dom.btnRedo = document.getElementById('btn-redo');
    dom.selectSample = document.getElementById('select-sample');
    dom.btnOpenOmr = document.getElementById('btn-open-omr');
    dom.btnExportMenu = document.getElementById('btn-export-menu');
    dom.exportMenu = document.getElementById('export-menu');
    dom.inputImportFile = document.getElementById('input-import-file');
    dom.btnExportXml = document.getElementById('btn-export-xml');
    dom.btnExportMidi = document.getElementById('btn-export-midi');
    dom.btnExportSvg = document.getElementById('btn-export-svg');
    dom.btnExportJson = document.getElementById('btn-export-json');
    dom.btnPrint = document.getElementById('btn-print');

    dom.durationBtns = Array.from(document.querySelectorAll('.duration-btn'));
    dom.btnDotted = document.getElementById('btn-dotted');
    dom.btnRest = document.getElementById('btn-rest');
    dom.accBtns = Array.from(document.querySelectorAll('.acc-btn'));
    dom.selectClef = document.getElementById('select-clef');
    dom.selectKey = document.getElementById('select-key');
    dom.selectTime = document.getElementById('select-time');
    dom.btnAddMeasure = document.getElementById('btn-add-measure');
    dom.btnRemoveMeasure = document.getElementById('btn-remove-measure');
    dom.btnDeleteNote = document.getElementById('btn-delete-note');

    dom.pianoKeys = document.getElementById('piano-keys');
    dom.btnOctDown = document.getElementById('btn-oct-down');
    dom.btnOctUp = document.getElementById('btn-oct-up');
    dom.octaveLabel = document.getElementById('octave-label');
    dom.statusSelection = document.getElementById('status-selection');
    dom.statusMeasure = document.getElementById('status-measure');

    // OMR
    dom.omrModal = document.getElementById('omr-modal');
    dom.btnCloseOmr = document.getElementById('btn-close-omr');
    dom.btnCancelOmr = document.getElementById('btn-cancel-omr');
    dom.btnApplyOmr = document.getElementById('btn-apply-omr');
    dom.omrDropzone = document.getElementById('omr-dropzone');
    dom.inputOmrFile = document.getElementById('input-omr-file');
    dom.btnOmrDemo = document.getElementById('btn-omr-demo');
    dom.omrSettingsBar = document.getElementById('omr-settings-bar');
    dom.omrWorkspace = document.getElementById('omr-workspace');
    dom.omrClef = document.getElementById('omr-clef');
    dom.omrTime = document.getElementById('omr-time');
    dom.omrThreshold = document.getElementById('omr-threshold');
    dom.omrThreshVal = document.getElementById('omr-thresh-val');
    dom.omrManualDur = document.getElementById('omr-manual-dur');
    dom.omrStats = document.getElementById('omr-stats');
    dom.omrCanvas = document.getElementById('omr-canvas');
    dom.omrPreviewSvg = document.getElementById('omr-preview-svg');
  }

  function pushUndo() {
    state.undoStack.push(cloneDeep(state.score));
    if (state.undoStack.length > 50) state.undoStack.shift();
    state.redoStack = [];
    updateUndoButtons();
  }

  function updateUndoButtons() {
    dom.btnUndo.disabled = state.undoStack.length === 0;
    dom.btnRedo.disabled = state.redoStack.length === 0;
  }

  function undo() {
    if (!state.undoStack.length) return;
    state.redoStack.push(cloneDeep(state.score));
    state.score = state.undoStack.pop();
    state.selected = null;
    syncMetadataInputs();
    render();
  }

  function redo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(cloneDeep(state.score));
    state.score = state.redoStack.pop();
    state.selected = null;
    syncMetadataInputs();
    render();
  }

  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.score));
    } catch {
      // ignore quota errors
    }
  }

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.measures) && parsed.measures.length > 0) {
        state.score = parsed;
      }
    } catch {
      // ignore
    }
  }

  function syncMetadataInputs() {
    dom.inputTitle.value = state.score.title || '';
    dom.inputComposer.value = state.score.composer || '';
    dom.inputTempo.value = state.score.tempo || 100;
    dom.selectClef.value = state.score.clef || 'treble';
    dom.selectKey.value = String(state.score.keyFifths || 0);
    dom.selectTime.value = `${state.score.timeSignature.beats}/${state.score.timeSignature.beatType}`;
  }

  function syncToolbarUi() {
    dom.durationBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.duration === state.activeDuration);
    });
    dom.btnDotted.setAttribute('aria-pressed', String(state.activeDotted));
    dom.btnRest.setAttribute('aria-pressed', String(state.activeRest));
    dom.accBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.acc === state.activeAccidental);
    });
    dom.btnDeleteNote.disabled = !state.selected;
    updateUndoButtons();
  }

  function updateStatusBar(hoverText = null) {
    const totalMeasures = state.score.measures.length;
    const totalNotes = state.score.measures.reduce((s, m) => s + (m.items?.length || 0), 0);
    dom.statusMeasure.textContent = `${totalMeasures} mesure${totalMeasures > 1 ? 's' : ''} · ${totalNotes} symbole${totalNotes > 1 ? 's' : ''} · ${state.score.timeSignature.beats}/${state.score.timeSignature.beatType}`;

    if (hoverText) {
      dom.statusSelection.textContent = hoverText;
    } else if (state.selected) {
      const m = state.score.measures[state.selected.measureIndex];
      const item = m?.items?.[state.selected.itemIndex];
      if (item) {
        const durLabel = theory.DURATIONS[item.duration]?.label || item.duration;
        const used = theory.getMeasureUsedTicks(m) / 4;
        const cap = theory.getMeasureCapacityTicks(state.score.timeSignature) / 4;
        dom.statusSelection.textContent = `Sélection : ${theory.formatPitchFr(item)} (${durLabel}${item.dotted ? ' pointée' : ''}) — Mesure ${state.selected.measureIndex + 1} (${used}/${cap} temps) · Flèches ↑↓ pour transposer, Suppr pour effacer`;
        return;
      }
    } else {
      dom.statusSelection.textContent = 'Prêt — Cliquez sur une portée pour saisir une note, ou sur une note existante pour la modifier';
    }
  }

  function render() {
    state.layout = engraver.renderScore(dom.scoreSvg, state.score, {
      selected: state.selected,
      playing: state.playing,
      ghost: state.ghost,
    });
    syncToolbarUi();
    updateStatusBar();
    saveToStorage();
  }

  /**
   * Convertit les coordonnées client de la souris en coordonnées internes SVG.
   */
  function clientToSvgCoords(clientX, clientY) {
    const rect = dom.scoreSvg.getBoundingClientRect();
    const viewBox = dom.scoreSvg.viewBox.baseVal;
    const scaleX = viewBox.width / Math.max(1, rect.width);
    const scaleY = viewBox.height / Math.max(1, rect.height);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  function hitTestScore(svgX, svgY) {
    if (!state.layout) return null;
    for (const mBox of state.layout.measureBoxes) {
      if (svgX >= mBox.x && svgX <= mBox.x + mBox.width && svgY >= mBox.y && svgY <= mBox.y + mBox.height) {
        // Chercher d'abord si on clique près d'une note existante
        let closestItem = null;
        let bestDist = 14;
        for (const it of mBox.items) {
          const dist = Math.hypot(svgX - it.x, svgY - it.y);
          if (dist < bestDist) {
            bestDist = dist;
            closestItem = it.itemIndex;
          }
        }
        const offset = engraver.yToOffset(mBox.staffTopY, svgY);
        return { measureIndex: mBox.measureIndex, itemIndex: closestItem, offset };
      }
    }
    return null;
  }

  function insertNoteByPitch(letter, octave, accidental = null) {
    pushUndo();
    let targetMeasure = 0;
    if (state.selected) {
      targetMeasure = state.selected.measureIndex;
    } else {
      const lastNonEmpty = state.score.measures.reduce((acc, m, i) => (m.items && m.items.length > 0 ? i : acc), -1);
      targetMeasure = lastNonEmpty >= 0 ? lastNonEmpty : 0;
    }
    const item = {
      isRest: state.activeRest,
      letter,
      octave,
      duration: state.activeDuration,
      dotted: state.activeDotted,
      accidental: state.activeRest ? null : accidental !== null ? accidental : state.activeAccidental,
    };

    const inserted = theory.appendItemSmart(state.score, targetMeasure, item);
    state.selected = inserted;
    if (!item.isRest) {
      player.playNotePreview(item.letter, item.octave, item.accidental, state.score.keyFifths);
    }
    render();
  }

  function deleteSelectedItem() {
    if (!state.selected) return;
    const { measureIndex, itemIndex } = state.selected;
    const measure = state.score.measures[measureIndex];
    if (!measure || !measure.items[itemIndex]) return;

    pushUndo();
    measure.items.splice(itemIndex, 1);
    if (measure.items.length === 0) {
      state.selected = null;
    } else {
      state.selected = {
        measureIndex,
        itemIndex: Math.min(itemIndex, measure.items.length - 1),
      };
    }
    render();
  }

  function transposeSelected(deltaSteps) {
    if (!state.selected) return;
    const item = state.score.measures[state.selected.measureIndex]?.items?.[state.selected.itemIndex];
    if (!item || item.isRest) return;

    pushUndo();
    const curStep = theory.pitchToStep(item.letter, item.octave);
    const nextPitch = theory.stepToPitch(curStep + deltaSteps);
    item.letter = nextPitch.letter;
    item.octave = nextPitch.octave;
    player.playNotePreview(item.letter, item.octave, item.accidental, state.score.keyFifths);
    render();
  }

  function applyToolbarChangeToSelected(mutator) {
    if (!state.selected) return;
    const item = state.score.measures[state.selected.measureIndex]?.items?.[state.selected.itemIndex];
    if (!item) return;
    pushUndo();
    mutator(item);
    render();
  }

  function buildPianoDock() {
    const keys = [
      { label: 'Do', letter: 'C', acc: null, black: false },
      { label: 'Do♯', letter: 'C', acc: '#', black: true },
      { label: 'Ré', letter: 'D', acc: null, black: false },
      { label: 'Mi♭', letter: 'E', acc: 'b', black: true },
      { label: 'Mi', letter: 'E', acc: null, black: false },
      { label: 'Fa', letter: 'F', acc: null, black: false },
      { label: 'Fa♯', letter: 'F', acc: '#', black: true },
      { label: 'Sol', letter: 'G', acc: null, black: false },
      { label: 'Sol♯', letter: 'G', acc: '#', black: true },
      { label: 'La', letter: 'A', acc: null, black: false },
      { label: 'Si♭', letter: 'B', acc: 'b', black: true },
      { label: 'Si', letter: 'B', acc: null, black: false },
    ];

    dom.pianoKeys.innerHTML = '';
    for (const k of keys) {
      const btn = document.createElement('button');
      btn.className = `piano-key${k.black ? ' black' : ''}`;
      btn.textContent = `${k.label}${state.pianoOctave}`;
      btn.addEventListener('click', () => {
        insertNoteByPitch(k.letter, state.pianoOctave, k.acc);
      });
      dom.pianoKeys.appendChild(btn);
    }
    dom.octaveLabel.textContent = String(state.pianoOctave);
  }

  function togglePlayback() {
    if (player.isPlaying) {
      player.stop();
      state.playing = null;
      dom.btnPlay.classList.remove('playing');
      dom.playLabel.textContent = 'Lire';
      render();
      return;
    }

    const startMeasure = state.selected ? state.selected.measureIndex : 0;
    dom.btnPlay.classList.add('playing');
    dom.playLabel.textContent = 'Arrêter';

    player.playScore(state.score, {
      startMeasure,
      metronome: state.metronome,
      onProgress: (pos) => {
        state.playing = pos;
        render();
      },
      onFinish: () => {
        state.playing = null;
        dom.btnPlay.classList.remove('playing');
        dom.playLabel.textContent = 'Lire';
        render();
      },
    });
  }

  function downloadFile(filename, content, mimeType) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function slugifyTitle() {
    return (state.score.title || 'partition')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'partition';
  }

  // ==================== STUDIO OMR ====================

  function openOmrModal() {
    dom.omrModal.classList.remove('hidden');
  }

  function closeOmrModal() {
    dom.omrModal.classList.add('hidden');
  }

  function parseTimeStr(str) {
    const [b, t] = str.split('/').map((n) => parseInt(n, 10));
    return { beats: b || 4, beatType: t || 4 };
  }

  function runOmrAnalysis() {
    if (!state.omrSourceImage) return;
    const clef = dom.omrClef.value;
    const thresholdOffset = parseInt(dom.omrThreshold.value, 10) || 0;
    const timeSignature = parseTimeStr(dom.omrTime.value);
    dom.omrThreshVal.textContent = String(thresholdOffset);

    const analysis = omr.analyzeSheetImage(state.omrSourceImage, {
      clef,
      thresholdOffset,
      timeSignature,
    });
    state.omrAnalysis = analysis;
    refreshOmrViews();
  }

  function refreshOmrViews() {
    const a = state.omrAnalysis;
    if (!a) return;

    dom.omrSettingsBar.classList.remove('hidden');
    dom.omrWorkspace.classList.remove('hidden');

    omr.drawOmrOverlay(dom.omrCanvas, a);

    const timeSignature = parseTimeStr(dom.omrTime.value);
    const measures = omr.buildMeasuresFromDetections(a.systems, a.detections, timeSignature);
    a.measures = measures;

    dom.omrStats.textContent = `${a.staves.length} portée${a.staves.length > 1 ? 's' : ''} · ${measures.length} mesure${measures.length > 1 ? 's' : ''} · ${a.detections.length} note${a.detections.length > 1 ? 's' : ''}`;
    dom.btnApplyOmr.disabled = a.detections.length === 0;

    const previewScore = {
      title: 'Aperçu OMR',
      composer: '',
      tempo: state.score.tempo || 100,
      clef: dom.omrClef.value,
      keyFifths: 0,
      timeSignature,
      measures,
    };
    engraver.renderScore(dom.omrPreviewSvg, previewScore, { compact: true });
  }

  function loadOmrImageFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        state.omrSourceImage = img;
        runOmrAnalysis();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function handleOmrCanvasClick(e) {
    const a = state.omrAnalysis;
    if (!a || a.staves.length === 0) return;

    const rect = dom.omrCanvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) * a.width) / Math.max(1, rect.width);
    const cy = ((e.clientY - rect.top) * a.height) / Math.max(1, rect.height);

    // 1. Vérifier si l'utilisateur clique sur une note déjà détectée pour la retirer
    const hitIdx = a.detections.findIndex((det) => {
      const d = a.staves[det.staffIndex]?.staffSpace || 12;
      return Math.hypot(det.cx - cx, det.cy - cy) <= Math.max(9, d * 0.75);
    });

    if (hitIdx !== -1) {
      a.detections.splice(hitIdx, 1);
      refreshOmrViews();
      return;
    }

    // 2. Sinon, trouver la portée la plus proche et ajouter une note manuellement
    let bestStaffIdx = -1;
    let bestDist = Infinity;
    a.staves.forEach((st, idx) => {
      const midY = (st.yTop + st.yBottom) / 2;
      const dist = Math.abs(cy - midY);
      if (dist < bestDist && dist <= st.staffSpace * 5.5) {
        bestDist = dist;
        bestStaffIdx = idx;
      }
    });
    if (bestStaffIdx === -1) return;

    const staff = a.staves[bestStaffIdx];
    const offset = Math.round((staff.yBottom - cy) / (staff.staffSpace / 2));
    const snappedY = staff.yBottom - offset * (staff.staffSpace / 2);
    const step = theory.staffOffsetToStep(dom.omrClef.value, offset);
    const pitch = theory.stepToPitch(step);

    a.detections.push({
      id: theory.createNoteId(),
      staffIndex: bestStaffIdx,
      cx,
      cy: snappedY,
      offset,
      isRest: false,
      letter: pitch.letter,
      octave: pitch.octave,
      duration: dom.omrManualDur.value || 'quarter',
      dotted: false,
      accidental: null,
    });
    a.detections.sort((d1, d2) => (d1.staffIndex - d2.staffIndex) || (d1.cx - d2.cx));
    refreshOmrViews();
  }

  function applyOmrToMainScore() {
    if (!state.omrAnalysis) return;
    pushUndo();
    const timeSignature = parseTimeStr(dom.omrTime.value);
    state.score = {
      title: 'Partition convertie (OMR)',
      composer: 'Importée depuis image',
      tempo: state.score.tempo || 100,
      clef: dom.omrClef.value,
      keyFifths: 0,
      timeSignature,
      measures: cloneDeep(state.omrAnalysis.measures),
    };
    state.selected = null;
    syncMetadataInputs();
    render();
    closeOmrModal();
  }

  // ==================== ÉVÉNEMENTS ====================

  function bindEvents() {
    // Métadonnées
    dom.inputTitle.addEventListener('input', () => {
      state.score.title = dom.inputTitle.value;
      render();
    });
    dom.inputComposer.addEventListener('input', () => {
      state.score.composer = dom.inputComposer.value;
      render();
    });
    dom.inputTempo.addEventListener('change', () => {
      const val = Math.max(30, Math.min(260, parseInt(dom.inputTempo.value, 10) || 100));
      state.score.tempo = val;
      dom.inputTempo.value = val;
      render();
    });

    // Transport
    dom.btnPlay.addEventListener('click', togglePlayback);
    dom.btnMetronome.addEventListener('click', () => {
      state.metronome = !state.metronome;
      dom.btnMetronome.setAttribute('aria-pressed', String(state.metronome));
    });

    // Undo / Redo
    dom.btnUndo.addEventListener('click', undo);
    dom.btnRedo.addEventListener('click', redo);

    // Modèles
    dom.selectSample.addEventListener('change', () => {
      const key = dom.selectSample.value;
      if (!key) return;
      pushUndo();
      if (key === 'empty') {
        state.score = theory.createEmptyScore();
      } else if (theory.SAMPLE_SCORES[key]) {
        state.score = cloneDeep(theory.SAMPLE_SCORES[key]);
      }
      state.selected = null;
      dom.selectSample.value = '';
      syncMetadataInputs();
      render();
    });

    // Menu Export / Import
    dom.btnExportMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.exportMenu.classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!dom.exportMenu.contains(e.target) && e.target !== dom.btnExportMenu) {
        dom.exportMenu.classList.add('hidden');
      }
    });

    dom.inputImportFile.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const text = ev.target.result;
          let imported;
          if (file.name.toLowerCase().endsWith('.json')) {
            imported = JSON.parse(text);
          } else {
            imported = theory.importFromMusicXML(text);
          }
          pushUndo();
          state.score = imported;
          state.selected = null;
          syncMetadataInputs();
          render();
          dom.exportMenu.classList.add('hidden');
        } catch (err) {
          alert(`Impossible d'importer le fichier : ${err.message}`);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    dom.btnExportXml.addEventListener('click', () => {
      downloadFile(`${slugifyTitle()}.musicxml`, theory.exportToMusicXML(state.score), 'application/xml');
      dom.exportMenu.classList.add('hidden');
    });
    dom.btnExportMidi.addEventListener('click', () => {
      const bytes = theory.exportToMidiBytes(state.score);
      downloadFile(`${slugifyTitle()}.mid`, new Blob([bytes], { type: 'audio/midi' }), 'audio/midi');
      dom.exportMenu.classList.add('hidden');
    });
    dom.btnExportSvg.addEventListener('click', () => {
      const serializer = new XMLSerializer();
      const svgText = serializer.serializeToString(dom.scoreSvg);
      downloadFile(`${slugifyTitle()}.svg`, svgText, 'image/svg+xml');
      dom.exportMenu.classList.add('hidden');
    });
    dom.btnExportJson.addEventListener('click', () => {
      downloadFile(`${slugifyTitle()}.json`, JSON.stringify(state.score, null, 2), 'application/json');
      dom.exportMenu.classList.add('hidden');
    });
    dom.btnPrint.addEventListener('click', () => {
      dom.exportMenu.classList.add('hidden');
      window.print();
    });

    // Barre d'outils notation
    dom.durationBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeDuration = btn.dataset.duration;
        applyToolbarChangeToSelected((item) => {
          item.duration = state.activeDuration;
        });
        syncToolbarUi();
      });
    });

    dom.btnDotted.addEventListener('click', () => {
      state.activeDotted = !state.activeDotted;
      applyToolbarChangeToSelected((item) => {
        item.dotted = state.activeDotted;
      });
      syncToolbarUi();
    });

    dom.btnRest.addEventListener('click', () => {
      state.activeRest = !state.activeRest;
      syncToolbarUi();
    });

    dom.accBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const acc = btn.dataset.acc;
        state.activeAccidental = state.activeAccidental === acc ? null : acc;
        applyToolbarChangeToSelected((item) => {
          if (!item.isRest) item.accidental = state.activeAccidental;
        });
        syncToolbarUi();
      });
    });

    dom.selectClef.addEventListener('change', () => {
      pushUndo();
      state.score.clef = dom.selectClef.value;
      render();
    });

    dom.selectKey.addEventListener('change', () => {
      pushUndo();
      state.score.keyFifths = parseInt(dom.selectKey.value, 10) || 0;
      render();
    });

    dom.selectTime.addEventListener('change', () => {
      pushUndo();
      state.score.timeSignature = parseTimeStr(dom.selectTime.value);
      render();
    });

    dom.btnAddMeasure.addEventListener('click', () => {
      pushUndo();
      state.score.measures.push({ items: [] });
      render();
    });

    dom.btnRemoveMeasure.addEventListener('click', () => {
      if (state.score.measures.length <= 1) return;
      pushUndo();
      state.score.measures.pop();
      if (state.selected && state.selected.measureIndex >= state.score.measures.length) {
        state.selected = null;
      }
      render();
    });

    dom.btnDeleteNote.addEventListener('click', deleteSelectedItem);

    // Interaction SVG (survol + clic)
    dom.scoreSvg.addEventListener('mousemove', (e) => {
      const pt = clientToSvgCoords(e.clientX, e.clientY);
      const hit = hitTestScore(pt.x, pt.y);
      if (!hit || hit.itemIndex !== null) {
        if (state.ghost) {
          state.ghost = null;
          render();
        }
        return;
      }

      const nextGhost = {
        measureIndex: hit.measureIndex,
        offset: hit.offset,
        duration: state.activeDuration,
        dotted: state.activeDotted,
        accidental: state.activeAccidental,
        isRest: state.activeRest,
      };
      if (
        !state.ghost ||
        state.ghost.measureIndex !== nextGhost.measureIndex ||
        state.ghost.offset !== nextGhost.offset ||
        state.ghost.isRest !== nextGhost.isRest
      ) {
        state.ghost = nextGhost;
        render();
        const p = theory.stepToPitch(theory.staffOffsetToStep(state.score.clef, hit.offset));
        const label = nextGhost.isRest
          ? 'Silence'
          : theory.formatPitchFr({ letter: p.letter, octave: p.octave, accidental: state.activeAccidental });
        updateStatusBar(`Placer ${label} dans la mesure ${hit.measureIndex + 1}`);
      }
    });

    dom.scoreSvg.addEventListener('mouseleave', () => {
      if (state.ghost) {
        state.ghost = null;
        render();
      }
    });

    dom.scoreSvg.addEventListener('click', (e) => {
      const pt = clientToSvgCoords(e.clientX, e.clientY);
      const hit = hitTestScore(pt.x, pt.y);
      if (!hit) {
        state.selected = null;
        render();
        return;
      }

      if (hit.itemIndex !== null) {
        state.selected = { measureIndex: hit.measureIndex, itemIndex: hit.itemIndex };
        const item = state.score.measures[hit.measureIndex]?.items?.[hit.itemIndex];
        if (item && !item.isRest) {
          player.playNotePreview(item.letter, item.octave, item.accidental, state.score.keyFifths);
        }
        render();
        return;
      }

      // Insertion directe à la hauteur cliquée sur la portée
      pushUndo();
      const pitch = theory.stepToPitch(theory.staffOffsetToStep(state.score.clef, hit.offset));
      const newItem = {
        id: theory.createNoteId(),
        isRest: state.activeRest,
        letter: pitch.letter,
        octave: pitch.octave,
        duration: state.activeDuration,
        dotted: state.activeDotted,
        accidental: state.activeRest ? null : state.activeAccidental,
      };
      const inserted = theory.appendItemSmart(state.score, hit.measureIndex, newItem);
      state.selected = inserted;
      state.ghost = null;
      if (!newItem.isRest) {
        player.playNotePreview(newItem.letter, newItem.octave, newItem.accidental, state.score.keyFifths);
      }
      render();
    });

    // Octave piano
    dom.btnOctDown.addEventListener('click', () => {
      state.pianoOctave = Math.max(2, state.pianoOctave - 1);
      buildPianoDock();
    });
    dom.btnOctUp.addEventListener('click', () => {
      state.pianoOctave = Math.min(6, state.pianoOctave + 1);
      buildPianoDock();
    });

    // Raccourcis clavier globaux
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!dom.omrModal.classList.contains('hidden')) {
        if (e.key === 'Escape') closeOmrModal();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        togglePlayback();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelectedItem();
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        transposeSelected(1);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        transposeSelected(-1);
        return;
      }

      const durMap = { '1': 'whole', '2': 'half', '3': 'quarter', '4': 'eighth', '5': 'sixteenth' };
      if (durMap[e.key]) {
        state.activeDuration = durMap[e.key];
        applyToolbarChangeToSelected((it) => {
          it.duration = state.activeDuration;
        });
        syncToolbarUi();
        return;
      }

      if (e.key === '.') {
        state.activeDotted = !state.activeDotted;
        applyToolbarChangeToSelected((it) => {
          it.dotted = state.activeDotted;
        });
        syncToolbarUi();
        return;
      }

      if (e.key.toLowerCase() === 'r') {
        state.activeRest = !state.activeRest;
        syncToolbarUi();
        return;
      }

      const upper = e.key.toUpperCase();
      if (['C', 'D', 'E', 'F', 'G', 'A', 'B'].includes(upper)) {
        insertNoteByPitch(upper, state.pianoOctave);
      }
    });

    // Studio OMR
    dom.btnOpenOmr.addEventListener('click', openOmrModal);
    dom.btnCloseOmr.addEventListener('click', closeOmrModal);
    dom.btnCancelOmr.addEventListener('click', closeOmrModal);

    dom.inputOmrFile.addEventListener('change', (e) => {
      loadOmrImageFile(e.target.files?.[0]);
      e.target.value = '';
    });

    dom.omrDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dom.omrDropzone.classList.add('dragover');
    });
    dom.omrDropzone.addEventListener('dragleave', () => {
      dom.omrDropzone.classList.remove('dragover');
    });
    dom.omrDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dom.omrDropzone.classList.remove('dragover');
      loadOmrImageFile(e.dataTransfer.files?.[0]);
    });

    dom.btnOmrDemo.addEventListener('click', () => {
      const demoCanvas = omr.generateDemoSheetCanvas();
      state.omrSourceImage = demoCanvas;
      dom.omrClef.value = 'treble';
      dom.omrTime.value = '4/4';
      dom.omrThreshold.value = '0';
      runOmrAnalysis();
    });

    dom.omrClef.addEventListener('change', runOmrAnalysis);
    dom.omrTime.addEventListener('change', refreshOmrViews);
    dom.omrThreshold.addEventListener('input', runOmrAnalysis);
    dom.omrCanvas.addEventListener('click', handleOmrCanvasClick);
    dom.btnApplyOmr.addEventListener('click', applyOmrToMainScore);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initDom();
    loadFromStorage();
    syncMetadataInputs();
    buildPianoDock();
    bindEvents();
    render();
  });
})(window);
