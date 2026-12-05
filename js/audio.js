/**
 * Synthétiseur Web Audio API pour l'écoute de la partition et l'aperçu des notes.
 */
(function (global) {
  const P = (global.Partitura = global.Partitura || {});
  const { pitchToMidi, midiToFrequency, getNoteTicks } = P.theory;

  class ScoreAudioPlayer {
    constructor() {
      this.ctx = null;
      this.isPlaying = false;
      this.timers = [];
      this.activeOscillators = [];
      this.onProgress = null;
      this.onFinish = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return this.ctx;
    }

    playNotePreview(letter, octave, accidental = null, keyFifths = 0, durationSec = 0.35) {
      try {
        const ctx = this.ensureContext();
        const midi = pitchToMidi(letter, octave, accidental, keyFifths);
        const freq = midiToFrequency(midi);
        this.triggerPianoVoice(ctx, freq, ctx.currentTime, durationSec, 0.25);
      } catch {
        // Ignorer si l'AudioContext est bloqué
      }
    }

    triggerPianoVoice(ctx, freq, startTime, durationSec, gainLevel = 0.28) {
      const master = ctx.createGain();
      master.connect(ctx.destination);

      master.gain.setValueAtTime(0.0001, startTime);
      master.gain.exponentialRampToValueAtTime(gainLevel, startTime + 0.015);
      master.gain.exponentialRampToValueAtTime(gainLevel * 0.45, startTime + Math.min(0.18, durationSec * 0.45));
      master.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.06);

      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, startTime);

      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, startTime);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.22, startTime);

      osc1.connect(master);
      osc2.connect(g2);
      g2.connect(master);

      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + durationSec + 0.08);
      osc2.stop(startTime + durationSec + 0.08);

      this.activeOscillators.push(osc1, osc2);
    }

    playMetronomeClick(ctx, startTime, accent = false) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(accent ? 1200 : 850, startTime);
      gain.gain.setValueAtTime(accent ? 0.14 : 0.08, startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.05);
      this.activeOscillators.push(osc);
    }

    playScore(score, options = {}) {
      const { startMeasure = 0, metronome = false, onProgress, onFinish } = options;
      this.stop();

      const ctx = this.ensureContext();
      this.isPlaying = true;
      this.onProgress = onProgress;
      this.onFinish = onFinish;

      const quarterSec = 60 / Math.max(30, Math.min(260, score.tempo || 100));
      const tickSec = quarterSec / 4;

      let currentOffsetSec = 0.05;
      const baseTime = ctx.currentTime;

      for (let mIdx = startMeasure; mIdx < score.measures.length; mIdx++) {
        const measure = score.measures[mIdx];
        const items = measure.items || [];

        if (metronome && items.length > 0) {
          const measureTicks = items.reduce((s, it) => s + getNoteTicks(it.duration, it.dotted), 0);
          const beatTicks = score.timeSignature.beatType === 8 ? 2 : 4;
          const numClicks = Math.max(1, Math.ceil(measureTicks / beatTicks));
          for (let c = 0; c < numClicks; c++) {
            this.playMetronomeClick(ctx, baseTime + currentOffsetSec + c * beatTicks * tickSec, c === 0);
          }
        }

        for (let iIdx = 0; iIdx < items.length; iIdx++) {
          const item = items[iIdx];
          const ticks = getNoteTicks(item.duration, item.dotted);
          const durSec = ticks * tickSec;
          const noteStartSec = currentOffsetSec;

          if (!item.isRest) {
            const midi = pitchToMidi(item.letter, item.octave, item.accidental, score.keyFifths);
            const freq = midiToFrequency(midi);
            this.triggerPianoVoice(ctx, freq, baseTime + noteStartSec, Math.max(0.08, durSec * 0.92), 0.26);
          }

          const timerId = window.setTimeout(() => {
            if (this.isPlaying && this.onProgress) {
              this.onProgress({ measureIndex: mIdx, itemIndex: iIdx });
            }
          }, Math.max(0, noteStartSec * 1000));
          this.timers.push(timerId);

          currentOffsetSec += durSec;
        }
      }

      const endTimerId = window.setTimeout(() => {
        this.stop();
        if (onFinish) onFinish();
      }, Math.max(80, currentOffsetSec * 1000 + 80));
      this.timers.push(endTimerId);
    }

    stop() {
      this.isPlaying = false;
      for (const id of this.timers) window.clearTimeout(id);
      this.timers = [];
      for (const osc of this.activeOscillators) {
        try {
          osc.stop();
        } catch {
          // ignore
        }
      }
      this.activeOscillators = [];
    }
  }

  P.audio = { ScoreAudioPlayer };
})(window);
