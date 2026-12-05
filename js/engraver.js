/**
 * Moteur de gravure musicale SVG interactif (portées, clés, ligatures, silences, curseur, survol).
 */
(function (global) {
  const P = (global.Partitura = global.Partitura || {});
  const {
    KEY_SIGNATURES,
    stepToStaffOffset,
    staffOffsetToStep,
    stepToPitch,
    getNoteTicks,
    getMeasureCapacityTicks,
    getMeasureUsedTicks,
    formatPitchFr,
  } = P.theory;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const ENGRAVE_CFG = {
    pageWidth: 960,
    marginX: 48,
    topHeaderHeight: 108,
    staffLineGap: 10,
    systemHeight: 132,
    measuresPerSystem: 4,
    clefWidth: 38,
    timeSigWidth: 28,
    measurePadLeft: 14,
    measurePadRight: 14,
  };

  function el(tag, attrs = {}, children = []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== null && v !== undefined) {
        node.setAttribute(k, String(v));
      }
    }
    for (const child of children) {
      if (typeof child === 'string') {
        node.appendChild(document.createTextNode(child));
      } else if (child) {
        node.appendChild(child);
      }
    }
    return node;
  }

  function offsetToY(staffTopY, offsetFromBottom) {
    const bottomY = staffTopY + 4 * ENGRAVE_CFG.staffLineGap;
    return bottomY - offsetFromBottom * (ENGRAVE_CFG.staffLineGap / 2);
  }

  function yToOffset(staffTopY, y) {
    const bottomY = staffTopY + 4 * ENGRAVE_CFG.staffLineGap;
    return Math.round((bottomY - y) / (ENGRAVE_CFG.staffLineGap / 2));
  }

  function drawStaffLines(group, x1, x2, staffTopY) {
    for (let i = 0; i < 5; i++) {
      const y = staffTopY + i * ENGRAVE_CFG.staffLineGap;
      group.appendChild(el('line', { x1, y1: y, x2, y2: y, stroke: '#2c2c34', 'stroke-width': 1.15 }));
    }
  }

  function drawClef(group, clefId, x, staffTopY) {
    const g = el('g', { transform: `translate(${x}, ${staffTopY})` });
    if (clefId === 'treble') {
      g.appendChild(
        el('path', {
          d: 'M 14 48 C 7 48 4 42 7 37 C 10 33 15 35 15 39 C 15 42 12 43 11 42 C 12 45 17 46 19 42 C 21 38 20 26 17 12 C 15 2 18 -6 21 -8 C 23 -6 24 0 21 7 C 18 14 9 20 9 30 C 9 38 15 41 21 39 C 26 37 28 31 25 26 C 22 21 16 21 13 25 C 11 28 12 33 16 34 C 14 34 12 31 13 28 C 14 25 19 24 22 28 C 24 31 22 36 18 37 C 13 38 11 33 11 29 C 11 21 20 15 22 6 C 23 1 22 -3 20 -4 C 18 -2 17 4 19 13 L 22 41 C 23 48 19 53 14 53 C 10 53 8 50 9 47 C 10 45 13 45 14 48 Z',
          fill: '#18181f',
        })
      );
    } else if (clefId === 'bass') {
      g.appendChild(el('circle', { cx: 10, cy: 10, r: 3.6, fill: '#18181f' }));
      g.appendChild(
        el('path', {
          d: 'M 9 10 C 9 4 14 1 19 2 C 25 3 28 9 27 16 C 25 24 17 31 6 36 C 15 30 21 23 22 15 C 23 9 20 5 16 5 C 12 5 10 8 11 11 Z',
          fill: '#18181f',
        })
      );
      g.appendChild(el('circle', { cx: 31, cy: 6, r: 2, fill: '#18181f' }));
      g.appendChild(el('circle', { cx: 31, cy: 14, r: 2, fill: '#18181f' }));
    } else {
      g.appendChild(el('rect', { x: 5, y: 0, width: 3.2, height: 40, fill: '#18181f' }));
      g.appendChild(el('rect', { x: 10.5, y: 0, width: 1.4, height: 40, fill: '#18181f' }));
      g.appendChild(
        el('path', {
          d: 'M 13 20 C 17 16 20 12 20 7 C 20 3 17 1 14 2 C 17 2 18 5 17 9 C 16 14 13 18 12 20 C 13 22 16 26 17 31 C 18 35 17 38 14 38 C 17 39 20 37 20 33 C 20 28 17 24 13 20 Z',
          fill: '#18181f',
          stroke: '#18181f',
          'stroke-width': 1.2,
        })
      );
    }
    group.appendChild(g);
  }

  function drawAccidental(group, type, x, y, color = '#18181f') {
    if (type === '#') {
      group.appendChild(el('line', { x1: x - 2.2, y1: y - 9, x2: x - 2.2, y2: y + 9, stroke: color, 'stroke-width': 1.3 }));
      group.appendChild(el('line', { x1: x + 2.2, y1: y - 10, x2: x + 2.2, y2: y + 8, stroke: color, 'stroke-width': 1.3 }));
      group.appendChild(el('line', { x1: x - 5, y1: y - 2.5, x2: x + 5, y2: y - 4.5, stroke: color, 'stroke-width': 2.3 }));
      group.appendChild(el('line', { x1: x - 5, y1: y + 4.5, x2: x + 5, y2: y + 2.5, stroke: color, 'stroke-width': 2.3 }));
    } else if (type === 'b') {
      group.appendChild(el('line', { x1: x - 2.5, y1: y - 13, x2: x - 2.5, y2: y + 5, stroke: color, 'stroke-width': 1.4 }));
      group.appendChild(
        el('path', {
          d: `M ${x - 2.5} ${y - 2} C ${x + 4} ${y - 4}, ${x + 4.5} ${y + 2}, ${x - 2.5} ${y + 5}`,
          fill: 'none',
          stroke: color,
          'stroke-width': 1.7,
        })
      );
    } else if (type === 'n') {
      group.appendChild(el('line', { x1: x - 2.5, y1: y - 10, x2: x - 2.5, y2: y + 4, stroke: color, 'stroke-width': 1.3 }));
      group.appendChild(el('line', { x1: x + 2.5, y1: y - 4, x2: x + 2.5, y2: y + 10, stroke: color, 'stroke-width': 1.3 }));
      group.appendChild(el('line', { x1: x - 2.5, y1: y - 3, x2: x + 2.5, y2: y - 4.5, stroke: color, 'stroke-width': 2.1 }));
      group.appendChild(el('line', { x1: x - 2.5, y1: y + 4, x2: x + 2.5, y2: y + 2.5, stroke: color, 'stroke-width': 2.1 }));
    }
  }

  function drawKeySignature(group, clefId, keyFifths, startX, staffTopY) {
    const sig = KEY_SIGNATURES[String(keyFifths)] || KEY_SIGNATURES['0'];
    if (!sig.order.length) return 0;

    const sharpOffsetsTreble = [8, 5, 9, 6, 3, 7, 4];
    const flatOffsetsTreble = [4, 7, 3, 6, 2, 5, 1];
    const shift = clefId === 'bass' ? -2 : clefId === 'alto' ? -1 : 0;
    const offsets = sig.sharps > 0 ? sharpOffsetsTreble : flatOffsetsTreble;
    const type = sig.sharps > 0 ? '#' : 'b';

    let x = startX;
    for (let i = 0; i < sig.order.length; i++) {
      const y = offsetToY(staffTopY, offsets[i] + shift);
      drawAccidental(group, type, x, y, '#18181f');
      x += 11;
    }
    return sig.order.length * 11 + 6;
  }

  function drawTimeSignature(group, timeSig, x, staffTopY) {
    const textAttrs = {
      x: x + 10,
      'text-anchor': 'middle',
      'font-family': 'Georgia, "Times New Roman", serif',
      'font-weight': '700',
      'font-size': '21px',
      fill: '#18181f',
    };
    group.appendChild(el('text', { ...textAttrs, y: staffTopY + 17 }, [String(timeSig.beats)]));
    group.appendChild(el('text', { ...textAttrs, y: staffTopY + 37 }, [String(timeSig.beatType)]));
  }

  function drawLedgerLines(group, x, staffTopY, offset, color = '#2c2c34') {
    if (offset <= -2) {
      for (let o = -2; o >= offset; o -= 2) {
        const y = offsetToY(staffTopY, o);
        group.appendChild(el('line', { x1: x - 10, y1: y, x2: x + 10, y2: y, stroke: color, 'stroke-width': 1.25 }));
      }
    } else if (offset >= 10) {
      for (let o = 10; o <= offset; o += 2) {
        const y = offsetToY(staffTopY, o);
        group.appendChild(el('line', { x1: x - 10, y1: y, x2: x + 10, y2: y, stroke: color, 'stroke-width': 1.25 }));
      }
    }
  }

  function drawRest(group, duration, dotted, x, staffTopY, color) {
    if (duration === 'whole') {
      group.appendChild(el('rect', { x: x - 7, y: staffTopY + 10, width: 14, height: 5, fill: color }));
    } else if (duration === 'half') {
      group.appendChild(el('rect', { x: x - 7, y: staffTopY + 15, width: 14, height: 5, fill: color }));
    } else if (duration === 'quarter') {
      const cy = staffTopY + 20;
      group.appendChild(
        el('path', {
          d: `M ${x - 3} ${cy - 12} L ${x + 4} ${cy - 4} L ${x - 2} ${cy + 2} L ${x + 4} ${cy + 9} C ${x - 1} ${cy + 8}, ${x - 4} ${cy + 12}, ${x + 1} ${cy + 15}`,
          fill: 'none',
          stroke: color,
          'stroke-width': 2.6,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        })
      );
    } else if (duration === 'eighth' || duration === 'sixteenth') {
      const cy = staffTopY + 20;
      const drawFlagRest = (fx, fy) => {
        group.appendChild(el('circle', { cx: fx - 3, cy: fy, r: 2.5, fill: color }));
        group.appendChild(
          el('path', {
            d: `M ${fx - 1} ${fy + 1} Q ${fx + 3} ${fy + 2}, ${fx + 5} ${fy - 2}`,
            fill: 'none',
            stroke: color,
            'stroke-width': 1.8,
          })
        );
      };
      group.appendChild(
        el('line', { x1: x + 5, y1: cy - 8, x2: x - 2, y2: cy + 12, stroke: color, 'stroke-width': 1.8, 'stroke-linecap': 'round' })
      );
      drawFlagRest(x + 2, cy - 6);
      if (duration === 'sixteenth') drawFlagRest(x, cy + 2);
    }
    if (dotted) {
      group.appendChild(el('circle', { cx: x + 11, cy: staffTopY + 15, r: 2.1, fill: color }));
    }
  }

  function drawNoteHead(group, item, x, y, offset, staffTopY, color, isGhost = false) {
    drawLedgerLines(group, x, staffTopY, offset, isGhost ? color : '#2c2c34');
    if (item.accidental) {
      drawAccidental(group, item.accidental, x - 14, y, color);
    }
    const isHollow = item.duration === 'whole' || item.duration === 'half';
    const rx = item.duration === 'whole' ? 7.2 : 6.1;
    const ry = 4.4;
    group.appendChild(
      el('ellipse', {
        cx: x,
        cy: y,
        rx,
        ry,
        transform: item.duration === 'whole' ? undefined : `rotate(-18 ${x} ${y})`,
        fill: isHollow ? '#fffdf8' : color,
        stroke: color,
        'stroke-width': isHollow ? 2.1 : 1.1,
      })
    );
    if (item.dotted) {
      const dotY = offset % 2 === 0 ? y - 4 : y;
      group.appendChild(el('circle', { cx: x + 11, cy: dotY, r: 2.1, fill: color }));
    }
  }

  function drawFlag(group, stemX, tipY, stemUp, isSixteenth, color) {
    const dir = stemUp ? 1 : -1;
    const makeCurve = (offsetY) =>
      el('path', {
        d: `M ${stemX} ${tipY + dir * offsetY} C ${stemX + 8} ${tipY + dir * (offsetY + 6)}, ${stemX + 10} ${tipY + dir * (offsetY + 14)}, ${stemX + 4} ${tipY + dir * (offsetY + 21)}`,
        fill: 'none',
        stroke: color,
        'stroke-width': 2.2,
        'stroke-linecap': 'round',
      });
    group.appendChild(makeCurve(0));
    if (isSixteenth) group.appendChild(makeCurve(7));
  }

  function computeBeamGroups(renderedNotes) {
    const groups = [];
    let current = [];
    let accumTicks = 0;

    for (const rn of renderedNotes) {
      const ticks = getNoteTicks(rn.item.duration, rn.item.dotted);
      const beamable = !rn.item.isRest && (rn.item.duration === 'eighth' || rn.item.duration === 'sixteenth');
      const prevBeat = Math.floor(accumTicks / 4);
      accumTicks += ticks;

      if (beamable) {
        if (current.length > 0 && current[0].beatIndex !== prevBeat) {
          if (current.length >= 2) groups.push(current);
          current = [];
        }
        current.push({ ...rn, beatIndex: prevBeat });
      } else {
        if (current.length >= 2) groups.push(current);
        current = [];
      }
    }
    if (current.length >= 2) groups.push(current);
    return groups;
  }

  function renderScore(svgElement, score, options = {}) {
    const { selected = null, playing = null, ghost = null, compact = false } = options;

    const measures = score.measures || [{ items: [] }];
    const numSystems = Math.max(1, Math.ceil(measures.length / ENGRAVE_CFG.measuresPerSystem));
    const topH = compact ? 36 : ENGRAVE_CFG.topHeaderHeight;
    const totalHeight = topH + numSystems * ENGRAVE_CFG.systemHeight + 36;

    svgElement.innerHTML = '';
    svgElement.setAttribute('viewBox', `0 0 ${ENGRAVE_CFG.pageWidth} ${totalHeight}`);
    svgElement.setAttribute('width', '100%');

    svgElement.appendChild(
      el('rect', { x: 0, y: 0, width: ENGRAVE_CFG.pageWidth, height: totalHeight, fill: '#fffdf8', rx: 6 })
    );

    if (!compact) {
      svgElement.appendChild(
        el(
          'text',
          {
            x: ENGRAVE_CFG.pageWidth / 2,
            y: 44,
            'text-anchor': 'middle',
            'font-family': 'Georgia, "Times New Roman", serif',
            'font-size': '26px',
            'font-weight': '700',
            fill: '#18181f',
          },
          [score.title || 'Nouvelle Partition']
        )
      );
      svgElement.appendChild(
        el(
          'text',
          {
            x: ENGRAVE_CFG.pageWidth - ENGRAVE_CFG.marginX,
            y: 72,
            'text-anchor': 'end',
            'font-family': 'Georgia, "Times New Roman", serif',
            'font-style': 'italic',
            'font-size': '14px',
            fill: '#4a4a55',
          },
          [score.composer || '']
        )
      );
      svgElement.appendChild(
        el(
          'text',
          {
            x: ENGRAVE_CFG.marginX,
            y: 72,
            'text-anchor': 'start',
            'font-family': 'Inter, system-ui, sans-serif',
            'font-size': '13px',
            'font-weight': '600',
            fill: '#3a3a44',
          },
          [`♩ = ${score.tempo || 100}`]
        )
      );
    }

    const layout = { measureBoxes: [], itemPositions: new Map() };
    const capacityTicks = getMeasureCapacityTicks(score.timeSignature);
    const usableWidth = ENGRAVE_CFG.pageWidth - 2 * ENGRAVE_CFG.marginX;

    for (let sysIdx = 0; sysIdx < numSystems; sysIdx++) {
      const startM = sysIdx * ENGRAVE_CFG.measuresPerSystem;
      const endM = Math.min(measures.length, startM + ENGRAVE_CFG.measuresPerSystem);
      const countInSys = endM - startM;
      const staffTopY = topH + sysIdx * ENGRAVE_CFG.systemHeight;
      const sysX1 = ENGRAVE_CFG.marginX;
      const sysX2 = ENGRAVE_CFG.marginX + usableWidth;

      const sysGroup = el('g', { class: 'music-system' });
      drawStaffLines(sysGroup, sysX1, sysX2, staffTopY);

      sysGroup.appendChild(el('line', { x1: sysX1, y1: staffTopY, x2: sysX1, y2: staffTopY + 40, stroke: '#18181f', 'stroke-width': 1.8 }));

      let headerOffset = 8;
      drawClef(sysGroup, score.clef, sysX1 + headerOffset, staffTopY);
      headerOffset += ENGRAVE_CFG.clefWidth;
      headerOffset += drawKeySignature(sysGroup, score.clef, score.keyFifths, sysX1 + headerOffset, staffTopY);

      if (sysIdx === 0) {
        drawTimeSignature(sysGroup, score.timeSignature, sysX1 + headerOffset, staffTopY);
        headerOffset += ENGRAVE_CFG.timeSigWidth;
      }

      const remainingWidth = usableWidth - headerOffset;
      const measureWidth = remainingWidth / countInSys;

      for (let mOffset = 0; mOffset < countInSys; mOffset++) {
        const mIdx = startM + mOffset;
        const measure = measures[mIdx];
        const mx = sysX1 + headerOffset + mOffset * measureWidth;
        const isLastMeasure = mIdx === measures.length - 1;

        const mGroup = el('g', { class: 'measure-group', 'data-measure-index': mIdx });
        mGroup.appendChild(
          el(
            'text',
            { x: mx + 4, y: staffTopY - 10, 'font-family': 'Inter, system-ui, sans-serif', 'font-size': '10px', 'font-weight': '600', fill: '#8b8b97' },
            [String(mIdx + 1)]
          )
        );

        const usedTicks = getMeasureUsedTicks(measure);
        if (usedTicks > capacityTicks) {
          mGroup.appendChild(
            el('rect', {
              x: mx + 1,
              y: staffTopY - 4,
              width: measureWidth - 2,
              height: 48,
              fill: 'rgba(220, 38, 38, 0.06)',
              stroke: 'rgba(220, 38, 38, 0.45)',
              'stroke-dasharray': '4 3',
              rx: 4,
            })
          );
        }

        const barX = mx + measureWidth;
        if (isLastMeasure) {
          mGroup.appendChild(el('line', { x1: barX - 5, y1: staffTopY, x2: barX - 5, y2: staffTopY + 40, stroke: '#18181f', 'stroke-width': 1.2 }));
          mGroup.appendChild(el('line', { x1: barX - 1.5, y1: staffTopY, x2: barX - 1.5, y2: staffTopY + 40, stroke: '#18181f', 'stroke-width': 3.5 }));
        } else {
          mGroup.appendChild(el('line', { x1: barX, y1: staffTopY, x2: barX, y2: staffTopY + 40, stroke: '#2c2c34', 'stroke-width': 1.25 }));
        }

        const items = measure.items || [];
        const contentStartX = mx + ENGRAVE_CFG.measurePadLeft;
        const contentWidth = Math.max(40, measureWidth - ENGRAVE_CFG.measurePadLeft - ENGRAVE_CFG.measurePadRight);

        const renderedItems = [];
        let cursorTicks = 0;
        const denomTicks = Math.max(capacityTicks, usedTicks, 4);

        items.forEach((item, iIdx) => {
          const ticks = getNoteTicks(item.duration, item.dotted);
          const frac = (cursorTicks + ticks * 0.28) / denomTicks;
          const x = contentStartX + Math.min(0.94, Math.max(0.05, frac)) * contentWidth;
          cursorTicks += ticks;

          const isSelected = selected && selected.measureIndex === mIdx && selected.itemIndex === iIdx;
          const isPlaying = playing && playing.measureIndex === mIdx && playing.itemIndex === iIdx;
          const color = isPlaying ? '#059669' : isSelected ? '#4f46e5' : '#18181f';

          const offset = item.isRest
            ? 4
            : stepToStaffOffset(score.clef, item.octave * 7 + ['C', 'D', 'E', 'F', 'G', 'A', 'B'].indexOf(item.letter));
          const y = offsetToY(staffTopY, offset);

          if (isSelected || isPlaying) {
            mGroup.appendChild(
              el('rect', {
                x: x - 13,
                y: Math.min(staffTopY - 8, y - 16),
                width: 26,
                height: Math.max(56, Math.abs(y - (staffTopY + 20)) + 40),
                rx: 6,
                fill: isPlaying ? 'rgba(16, 185, 129, 0.16)' : 'rgba(79, 70, 229, 0.12)',
                stroke: isPlaying ? 'rgba(5, 150, 105, 0.5)' : 'rgba(79, 70, 229, 0.45)',
                'stroke-width': 1,
              })
            );
          }

          const itemObj = { item, iIdx, x, y, offset, color, stemUp: offset < 4 };
          renderedItems.push(itemObj);

          if (item.isRest) {
            drawRest(mGroup, item.duration, item.dotted, x, staffTopY, color);
          } else {
            drawNoteHead(mGroup, item, x, y, offset, staffTopY, color);
          }

          layout.itemPositions.set(`${mIdx}:${iIdx}`, { x, y, measureIndex: mIdx, itemIndex: iIdx });
        });

        const beamGroups = computeBeamGroups(renderedItems);
        const beamedSet = new Set();
        for (const bGroup of beamGroups) {
          bGroup.forEach((n) => beamedSet.add(n.iIdx));
          const avgOffset = bGroup.reduce((s, n) => s + n.offset, 0) / bGroup.length;
          const stemUp = avgOffset < 4;
          const stemXOffset = stemUp ? 5.5 : -5.5;
          const first = bGroup[0];
          const last = bGroup[bGroup.length - 1];
          const rawSlope = (last.y - first.y) / Math.max(1, last.x - first.x);
          const slope = Math.max(-0.22, Math.min(0.22, rawSlope));

          const stemLen = 30;
          let tipYFirst = first.y + (stemUp ? -stemLen : stemLen);
          let tipYLast = tipYFirst + slope * (last.x - first.x);

          for (const n of bGroup) {
            const beamYAtN = tipYFirst + slope * (n.x - first.x);
            const dist = stemUp ? n.y - beamYAtN : beamYAtN - n.y;
            if (dist < 22) {
              const adjust = 22 - dist;
              tipYFirst += stemUp ? -adjust : adjust;
              tipYLast += stemUp ? -adjust : adjust;
            }
          }

          for (const n of bGroup) {
            const sx = n.x + stemXOffset;
            const beamY = tipYFirst + slope * (n.x - first.x);
            mGroup.appendChild(el('line', { x1: sx, y1: n.y, x2: sx, y2: beamY, stroke: n.color, 'stroke-width': 1.5 }));
          }

          const xStart = first.x + stemXOffset;
          const xEnd = last.x + stemXOffset;
          mGroup.appendChild(
            el('polygon', {
              points: `${xStart},${tipYFirst} ${xEnd},${tipYLast} ${xEnd},${tipYLast + (stemUp ? 4.5 : -4.5)} ${xStart},${tipYFirst + (stemUp ? 4.5 : -4.5)}`,
              fill: '#18181f',
            })
          );

          for (let k = 0; k < bGroup.length; k++) {
            if (bGroup[k].item.duration !== 'sixteenth') continue;
            const cur = bGroup[k];
            const next = bGroup[k + 1];
            const prev = bGroup[k - 1];
            let sx1, sx2;
            if (next && next.item.duration === 'sixteenth') {
              sx1 = cur.x + stemXOffset;
              sx2 = next.x + stemXOffset;
            } else if (prev && prev.item.duration === 'sixteenth') {
              continue;
            } else {
              sx1 = cur.x + stemXOffset;
              sx2 = next ? sx1 + 10 : sx1 - 10;
            }
            const y1 = tipYFirst + slope * (sx1 - stemXOffset - first.x) + (stemUp ? 7 : -7);
            const y2 = tipYFirst + slope * (sx2 - stemXOffset - first.x) + (stemUp ? 7 : -7);
            mGroup.appendChild(
              el('polygon', {
                points: `${sx1},${y1} ${sx2},${y2} ${sx2},${y2 + (stemUp ? 4 : -4)} ${sx1},${y1 + (stemUp ? 4 : -4)}`,
                fill: '#18181f',
              })
            );
          }
        }

        for (const n of renderedItems) {
          if (n.item.isRest || n.item.duration === 'whole' || beamedSet.has(n.iIdx)) continue;
          const stemUp = n.stemUp;
          const sx = n.x + (stemUp ? 5.5 : -5.5);
          const tipY = n.y + (stemUp ? -31 : 31);
          mGroup.appendChild(el('line', { x1: sx, y1: n.y, x2: sx, y2: tipY, stroke: n.color, 'stroke-width': 1.5 }));
          if (n.item.duration === 'eighth' || n.item.duration === 'sixteenth') {
            drawFlag(mGroup, sx, tipY, stemUp, n.item.duration === 'sixteenth', n.color);
          }
        }

        if (ghost && ghost.measureIndex === mIdx) {
          const gTicks = getNoteTicks(ghost.duration, ghost.dotted);
          const gFrac = Math.min(0.92, Math.max(0.08, (cursorTicks + gTicks * 0.25) / Math.max(capacityTicks, usedTicks + gTicks, 4)));
          const gx = items.length === 0 ? contentStartX + 18 : contentStartX + gFrac * contentWidth;
          const gy = offsetToY(staffTopY, ghost.isRest ? 4 : ghost.offset);
          const ghostGroup = el('g', { opacity: '0.45', 'pointer-events': 'none' });

          if (ghost.isRest) {
            drawRest(ghostGroup, ghost.duration, ghost.dotted, gx, staffTopY, '#4f46e5');
          } else {
            const fakePitch = stepToPitch(staffOffsetToStep(score.clef, ghost.offset));
            const fakeNote = {
              letter: fakePitch.letter,
              octave: fakePitch.octave,
              duration: ghost.duration,
              dotted: ghost.dotted,
              accidental: ghost.accidental,
            };
            drawNoteHead(ghostGroup, fakeNote, gx, gy, ghost.offset, staffTopY, '#4f46e5', true);
            if (ghost.duration !== 'whole') {
              const stemUp = ghost.offset < 4;
              const sx = gx + (stemUp ? 5.5 : -5.5);
              ghostGroup.appendChild(el('line', { x1: sx, y1: gy, x2: sx, y2: gy + (stemUp ? -30 : 30), stroke: '#4f46e5', 'stroke-width': 1.5 }));
            }
            ghostGroup.appendChild(
              el(
                'text',
                {
                  x: gx,
                  y: staffTopY - 14,
                  'text-anchor': 'middle',
                  'font-family': 'Inter, system-ui, sans-serif',
                  'font-size': '11px',
                  'font-weight': '700',
                  fill: '#4f46e5',
                },
                [formatPitchFr(fakeNote)]
              )
            );
          }
          mGroup.appendChild(ghostGroup);
        }

        layout.measureBoxes.push({
          measureIndex: mIdx,
          x: mx,
          y: staffTopY - 30,
          width: measureWidth,
          height: 102,
          staffTopY,
          items: renderedItems.map((r) => ({ x: r.x, y: r.y, itemIndex: r.iIdx })),
        });

        sysGroup.appendChild(mGroup);
      }

      svgElement.appendChild(sysGroup);
    }

    return layout;
  }

  P.engraver = {
    ENGRAVE_CFG,
    offsetToY,
    yToOffset,
    renderScore,
  };
})(window);
