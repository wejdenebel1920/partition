/**
 * Modèle de données musicales, théorie et import/export (JSON, MusicXML, MIDI).
 */
(function (global) {
  const P = (global.Partitura = global.Partitura || {});

  const CLEFS = {
    treble: {
      id: 'treble',
      label: 'Clé de Sol',
      bottomLineStep: 4 * 7 + 2, // E4 = 30
      xmlSign: 'G',
      xmlLine: 2,
    },
    bass: {
      id: 'bass',
      label: 'Clé de Fa',
      bottomLineStep: 2 * 7 + 4, // G2 = 18
      xmlSign: 'F',
      xmlLine: 4,
    },
    alto: {
      id: 'alto',
      label: 'Clé d’Ut 3',
      bottomLineStep: 3 * 7 + 3, // F3 = 24
      xmlSign: 'C',
      xmlLine: 3,
    },
  };

  const DURATIONS = {
    whole: { id: 'whole', label: 'Ronde', beats: 4, ticks: 16, xmlType: 'whole', shortcut: '1' },
    half: { id: 'half', label: 'Blanche', beats: 2, ticks: 8, xmlType: 'half', shortcut: '2' },
    quarter: { id: 'quarter', label: 'Noire', beats: 1, ticks: 4, xmlType: 'quarter', shortcut: '3' },
    eighth: { id: 'eighth', label: 'Croche', beats: 0.5, ticks: 2, xmlType: 'eighth', shortcut: '4' },
    sixteenth: { id: 'sixteenth', label: 'Double-croche', beats: 0.25, ticks: 1, xmlType: '16th', shortcut: '5' },
  };

  const KEY_SIGNATURES = {
    '0': { label: 'Do majeur / La mineur (0)', sharps: 0, flats: 0, order: [] },
    '1': { label: 'Sol majeur / Mi mineur (1♯)', sharps: 1, flats: 0, order: ['F'] },
    '2': { label: 'Ré majeur / Si mineur (2♯)', sharps: 2, flats: 0, order: ['F', 'C'] },
    '3': { label: 'La majeur / Fa♯ mineur (3♯)', sharps: 3, flats: 0, order: ['F', 'C', 'G'] },
    '4': { label: 'Mi majeur / Do♯ mineur (4♯)', sharps: 4, flats: 0, order: ['F', 'C', 'G', 'D'] },
    '-1': { label: 'Fa majeur / Ré mineur (1♭)', sharps: 0, flats: 1, order: ['B'] },
    '-2': { label: 'Si♭ majeur / Sol mineur (2♭)', sharps: 0, flats: 2, order: ['B', 'E'] },
    '-3': { label: 'Mi♭ majeur / Do mineur (3♭)', sharps: 0, flats: 3, order: ['B', 'E', 'A'] },
    '-4': { label: 'La♭ majeur / Fa mineur (4♭)', sharps: 0, flats: 4, order: ['B', 'E', 'A', 'D'] },
  };

  const TIME_SIGNATURES = [
    { label: '4/4', beats: 4, beatType: 4 },
    { label: '3/4', beats: 3, beatType: 4 },
    { label: '2/4', beats: 2, beatType: 4 },
    { label: '6/8', beats: 6, beatType: 8 },
    { label: '3/8', beats: 3, beatType: 8 },
    { label: '2/2', beats: 2, beatType: 2 },
  ];

  const LETTER_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const FRENCH_SOLFEGE = { C: 'Do', D: 'Ré', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  const SEMITONES_IN_OCTAVE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  function stepToPitch(step) {
    const octave = Math.floor(step / 7);
    const idx = ((step % 7) + 7) % 7;
    return { letter: LETTER_NAMES[idx], octave };
  }

  function pitchToStep(letter, octave) {
    const idx = LETTER_NAMES.indexOf(String(letter || 'C').toUpperCase());
    if (idx === -1) return 4 * 7;
    return octave * 7 + idx;
  }

  function staffOffsetToStep(clefId, offsetFromBottomLine) {
    const clef = CLEFS[clefId] || CLEFS.treble;
    return clef.bottomLineStep + offsetFromBottomLine;
  }

  function stepToStaffOffset(clefId, step) {
    const clef = CLEFS[clefId] || CLEFS.treble;
    return step - clef.bottomLineStep;
  }

  function getEffectiveAlter(letter, explicitAccidental, keyFifths = 0) {
    if (explicitAccidental === '#') return 1;
    if (explicitAccidental === 'b') return -1;
    if (explicitAccidental === 'n') return 0;
    const sig = KEY_SIGNATURES[String(keyFifths)] || KEY_SIGNATURES['0'];
    if (sig.sharps > 0 && sig.order.includes(letter)) return 1;
    if (sig.flats > 0 && sig.order.includes(letter)) return -1;
    return 0;
  }

  function pitchToMidi(letter, octave, accidental = null, keyFifths = 0) {
    const base = SEMITONES_IN_OCTAVE[letter] ?? 0;
    const alter = getEffectiveAlter(letter, accidental, keyFifths);
    return (octave + 1) * 12 + base + alter;
  }

  function midiToFrequency(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function formatPitchFr(note) {
    if (!note || note.isRest) return 'Silence';
    const name = FRENCH_SOLFEGE[note.letter] || note.letter;
    const acc = note.accidental === '#' ? '♯' : note.accidental === 'b' ? '♭' : note.accidental === 'n' ? '♮' : '';
    return `${name}${acc}${note.octave}`;
  }

  function getNoteTicks(durationId, dotted = false) {
    const base = DURATIONS[durationId]?.ticks ?? 4;
    return dotted ? Math.round(base * 1.5) : base;
  }

  function getMeasureCapacityTicks(timeSig) {
    const beats = timeSig?.beats ?? 4;
    const beatType = timeSig?.beatType ?? 4;
    return Math.round((beats * 16) / beatType);
  }

  function getMeasureUsedTicks(measure) {
    return (measure.items || []).reduce((sum, item) => sum + getNoteTicks(item.duration, item.dotted), 0);
  }

  function createNoteId() {
    return 'n_' + Math.random().toString(36).slice(2, 10);
  }

  function createEmptyScore() {
    return {
      title: 'Nouvelle Partition',
      composer: 'Compositeur',
      tempo: 100,
      clef: 'treble',
      keyFifths: 0,
      timeSignature: { beats: 4, beatType: 4 },
      measures: [{ items: [] }, { items: [] }, { items: [] }, { items: [] }],
    };
  }

  function appendItemSmart(score, measureIndex, item) {
    const capacity = getMeasureCapacityTicks(score.timeSignature);
    const itemTicks = getNoteTicks(item.duration, item.dotted);

    let idx = Math.max(0, Math.min(measureIndex, score.measures.length - 1));
    while (idx < score.measures.length) {
      const used = getMeasureUsedTicks(score.measures[idx]);
      if (used + itemTicks <= capacity) {
        score.measures[idx].items.push({ ...item, id: item.id || createNoteId() });
        return { measureIndex: idx, itemIndex: score.measures[idx].items.length - 1 };
      }
      idx++;
    }

    const newMeasure = { items: [{ ...item, id: item.id || createNoteId() }] };
    score.measures.push(newMeasure);
    return { measureIndex: score.measures.length - 1, itemIndex: 0 };
  }

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function exportToMusicXML(score) {
    const divisions = 4;
    const clef = CLEFS[score.clef] || CLEFS.treble;
    const lines = [];
    lines.push('<?xml version="1.0" encoding="UTF-8"?>');
    lines.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtd/partwise.dtd">');
    lines.push('<score-partwise version="3.1">');
    lines.push(`  <work><work-title>${escapeXml(score.title || 'Sans titre')}</work-title></work>`);
    lines.push('  <identification>');
    lines.push(`    <creator type="composer">${escapeXml(score.composer || '')}</creator>`);
    lines.push('  </identification>');
    lines.push('  <part-list>');
    lines.push('    <score-part id="P1"><part-name>Instrument</part-name></score-part>');
    lines.push('  </part-list>');
    lines.push('  <part id="P1">');

    score.measures.forEach((measure, mIdx) => {
      lines.push(`    <measure number="${mIdx + 1}">`);
      if (mIdx === 0) {
        lines.push('      <attributes>');
        lines.push(`        <divisions>${divisions}</divisions>`);
        lines.push(`        <key><fifths>${score.keyFifths || 0}</fifths></key>`);
        lines.push(`        <time><beats>${score.timeSignature.beats}</beats><beat-type>${score.timeSignature.beatType}</beat-type></time>`);
        lines.push(`        <clef><sign>${clef.xmlSign}</sign><line>${clef.xmlLine}</line></clef>`);
        lines.push('      </attributes>');
        lines.push(`      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${score.tempo || 100}</per-minute></metronome></direction-type><sound tempo="${score.tempo || 100}"/></direction>`);
      }

      for (const item of measure.items) {
        const durTicks = getNoteTicks(item.duration, item.dotted);
        const xmlType = DURATIONS[item.duration]?.xmlType || 'quarter';
        lines.push('      <note>');
        if (item.isRest) {
          lines.push('        <rest/>');
        } else {
          const alter =
            item.accidental === '#'
              ? 1
              : item.accidental === 'b'
              ? -1
              : item.accidental === 'n'
              ? 0
              : getEffectiveAlter(item.letter, null, score.keyFifths);
          lines.push('        <pitch>');
          lines.push(`          <step>${item.letter}</step>`);
          if (alter !== 0) lines.push(`          <alter>${alter}</alter>`);
          lines.push(`          <octave>${item.octave}</octave>`);
          lines.push('        </pitch>');
        }
        lines.push(`        <duration>${durTicks}</duration>`);
        lines.push(`        <type>${xmlType}</type>`);
        if (item.dotted) lines.push('        <dot/>');
        if (!item.isRest && item.accidental) {
          const accMap = { '#': 'sharp', b: 'flat', n: 'natural' };
          lines.push(`        <accidental>${accMap[item.accidental]}</accidental>`);
        }
        lines.push('      </note>');
      }

      lines.push('    </measure>');
    });

    lines.push('  </part>');
    lines.push('</score-partwise>');
    return lines.join('\n');
  }

  function importFromMusicXML(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('Fichier MusicXML invalide.');
    }

    const title = doc.querySelector('work-title')?.textContent?.trim() || 'Partition importée';
    const composer = doc.querySelector('creator[type="composer"]')?.textContent?.trim() || 'Inconnu';
    const fifths = parseInt(doc.querySelector('key > fifths')?.textContent || '0', 10) || 0;
    const beats = parseInt(doc.querySelector('time > beats')?.textContent || '4', 10) || 4;
    const beatType = parseInt(doc.querySelector('time > beat-type')?.textContent || '4', 10) || 4;
    const sign = doc.querySelector('clef > sign')?.textContent?.trim() || 'G';
    const clef = sign === 'F' ? 'bass' : sign === 'C' ? 'alto' : 'treble';
    const tempoText = doc.querySelector('sound[tempo]')?.getAttribute('tempo') || doc.querySelector('per-minute')?.textContent;
    const tempo = parseInt(tempoText || '100', 10) || 100;

    const typeToDuration = {
      whole: 'whole',
      half: 'half',
      quarter: 'quarter',
      eighth: 'eighth',
      '16th': 'sixteenth',
    };

    const part = doc.querySelector('part');
    const measureEls = part ? Array.from(part.querySelectorAll('measure')) : [];
    const measures = measureEls.map((mEl) => {
      const items = [];
      for (const nEl of Array.from(mEl.querySelectorAll('note'))) {
        if (nEl.querySelector('chord')) continue;
        const isRest = Boolean(nEl.querySelector('rest'));
        const xmlType = nEl.querySelector('type')?.textContent?.trim() || 'quarter';
        const duration = typeToDuration[xmlType] || 'quarter';
        const dotted = Boolean(nEl.querySelector('dot'));

        if (isRest) {
          items.push({ id: createNoteId(), isRest: true, duration, dotted });
        } else {
          const letter = nEl.querySelector('pitch > step')?.textContent?.trim() || 'C';
          const octave = parseInt(nEl.querySelector('pitch > octave')?.textContent || '4', 10);
          const accText = nEl.querySelector('accidental')?.textContent?.trim();
          const alterText = nEl.querySelector('pitch > alter')?.textContent?.trim();
          let accidental = null;
          if (accText === 'sharp') accidental = '#';
          else if (accText === 'flat') accidental = 'b';
          else if (accText === 'natural') accidental = 'n';
          else if (alterText === '1' && getEffectiveAlter(letter, null, fifths) !== 1) accidental = '#';
          else if (alterText === '-1' && getEffectiveAlter(letter, null, fifths) !== -1) accidental = 'b';

          items.push({ id: createNoteId(), isRest: false, letter, octave, duration, dotted, accidental });
        }
      }
      return { items };
    });

    if (measures.length === 0) measures.push({ items: [] });

    return {
      title,
      composer,
      tempo,
      clef,
      keyFifths: fifths,
      timeSignature: { beats, beatType },
      measures,
    };
  }

  function encodeVarLen(value) {
    let v = value >>> 0;
    const bytes = [v & 0x7f];
    while ((v >>= 7) > 0) {
      bytes.unshift((v & 0x7f) | 0x80);
    }
    return bytes;
  }

  function exportToMidiBytes(score) {
    const ppqn = 480;
    const tempoUs = Math.round(60000000 / Math.max(30, Math.min(260, score.tempo || 100)));
    const events = [];
    events.push({ delta: 0, bytes: [0xff, 0x51, 0x03, (tempoUs >> 16) & 0xff, (tempoUs >> 8) & 0xff, tempoUs & 0xff] });
    events.push({ delta: 0, bytes: [0xc0, 0x00] });

    let pendingDelta = 0;
    for (const measure of score.measures) {
      for (const item of measure.items) {
        const quarterUnits = getNoteTicks(item.duration, item.dotted) / 4;
        const midiTicks = Math.max(1, Math.round(quarterUnits * ppqn));
        if (item.isRest) {
          pendingDelta += midiTicks;
        } else {
          const midiNote = Math.max(0, Math.min(127, pitchToMidi(item.letter, item.octave, item.accidental, score.keyFifths)));
          events.push({ delta: pendingDelta, bytes: [0x90, midiNote, 96] });
          const gateTicks = Math.max(1, Math.round(midiTicks * 0.92));
          events.push({ delta: gateTicks, bytes: [0x80, midiNote, 0] });
          pendingDelta = midiTicks - gateTicks;
        }
      }
    }
    events.push({ delta: pendingDelta, bytes: [0xff, 0x2f, 0x00] });

    const trackBytes = [];
    for (const ev of events) {
      trackBytes.push(...encodeVarLen(ev.delta), ...ev.bytes);
    }

    const header = [0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, (ppqn >> 8) & 0xff, ppqn & 0xff];
    const len = trackBytes.length;
    const trackHeader = [0x4d, 0x54, 0x72, 0x6b, (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff];
    return new Uint8Array([...header, ...trackHeader, ...trackBytes]);
  }

  const SAMPLE_SCORES = {
    clairDeLaLune: {
      title: 'Au Clair de la Lune',
      composer: 'Traditionnel français',
      tempo: 108,
      clef: 'treble',
      keyFifths: 0,
      timeSignature: { beats: 4, beatType: 4 },
      measures: [
        {
          items: [
            { id: 's1', isRest: false, letter: 'G', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 's2', isRest: false, letter: 'G', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 's3', isRest: false, letter: 'G', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 's4', isRest: false, letter: 'A', octave: 4, duration: 'quarter', dotted: false, accidental: null },
          ],
        },
        {
          items: [
            { id: 's5', isRest: false, letter: 'B', octave: 4, duration: 'half', dotted: false, accidental: null },
            { id: 's6', isRest: false, letter: 'A', octave: 4, duration: 'half', dotted: false, accidental: null },
          ],
        },
        {
          items: [
            { id: 's7', isRest: false, letter: 'G', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 's8', isRest: false, letter: 'B', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 's9', isRest: false, letter: 'A', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 's10', isRest: false, letter: 'A', octave: 4, duration: 'quarter', dotted: false, accidental: null },
          ],
        },
        {
          items: [{ id: 's11', isRest: false, letter: 'G', octave: 4, duration: 'whole', dotted: false, accidental: null }],
        },
      ],
    },
    odeToJoy: {
      title: 'Hymne à la Joie',
      composer: 'L. van Beethoven',
      tempo: 116,
      clef: 'treble',
      keyFifths: 0,
      timeSignature: { beats: 4, beatType: 4 },
      measures: [
        {
          items: [
            { id: 'o1', isRest: false, letter: 'E', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 'o2', isRest: false, letter: 'E', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 'o3', isRest: false, letter: 'F', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 'o4', isRest: false, letter: 'G', octave: 4, duration: 'quarter', dotted: false, accidental: null },
          ],
        },
        {
          items: [
            { id: 'o5', isRest: false, letter: 'G', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 'o6', isRest: false, letter: 'F', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 'o7', isRest: false, letter: 'E', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 'o8', isRest: false, letter: 'D', octave: 4, duration: 'quarter', dotted: false, accidental: null },
          ],
        },
        {
          items: [
            { id: 'o9', isRest: false, letter: 'C', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 'o10', isRest: false, letter: 'C', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 'o11', isRest: false, letter: 'D', octave: 4, duration: 'quarter', dotted: false, accidental: null },
            { id: 'o12', isRest: false, letter: 'E', octave: 4, duration: 'quarter', dotted: false, accidental: null },
          ],
        },
        {
          items: [
            { id: 'o13', isRest: false, letter: 'E', octave: 4, duration: 'quarter', dotted: true, accidental: null },
            { id: 'o14', isRest: false, letter: 'D', octave: 4, duration: 'eighth', dotted: false, accidental: null },
            { id: 'o15', isRest: false, letter: 'D', octave: 4, duration: 'half', dotted: false, accidental: null },
          ],
        },
      ],
    },
  };

  P.theory = {
    CLEFS,
    DURATIONS,
    KEY_SIGNATURES,
    TIME_SIGNATURES,
    stepToPitch,
    pitchToStep,
    staffOffsetToStep,
    stepToStaffOffset,
    getEffectiveAlter,
    pitchToMidi,
    midiToFrequency,
    formatPitchFr,
    getNoteTicks,
    getMeasureCapacityTicks,
    getMeasureUsedTicks,
    createNoteId,
    createEmptyScore,
    appendItemSmart,
    exportToMusicXML,
    importFromMusicXML,
    exportToMidiBytes,
    SAMPLE_SCORES,
  };
})(window);
