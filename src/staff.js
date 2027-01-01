// An SVG staff in local coordinates. The top line is y=0, bottom y=40.
// All pitches, durations and accidentals are derived from the score plan.
const line = (x1, y1, x2, y2, width = 1) =>
  `<path fill="none" stroke="currentColor" stroke-width="${width}" d="M${x1} ${y1}L${x2} ${y2}"/>`;
const text = (x, y, label, size = 12) =>
  `<text font-size="${size}" text-anchor="middle" x="${x}" y="${y}">${label}</text>`;
const dot = (x, y, r = 1.8) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;

function clef(bass) {
  const shape = bass
    ? `<path d="M12 32C34 17 30 -1 19 2C14 3 12 7 12 10C9 5 15 -2 22 -1C37 1 36 21 12 32"/>${dot(15,10,3.8)}${dot(36,5)}${dot(36,15)}`
    : `<path d="M21 39C9 34 15 19 25 19C41 19 41 45 22 45C9 45 5 32 11 22C18 11 36 4 25 -15C16 -8 19 4 23 21L29 48C31 60 17 63 17 55L18 55C20 62 29 59 27 48L19 9C17 0 18 -7 25 -11C30 0 21 6 13 14C-2 28 7 47 23 47C45 47 44 14 24 15C11 16 6 36 21 39"/>${dot(19,54,3.4)}`;
  return shape + text(23, bass ? 55 : 74, '8', 12);
}

function accidental(sign) {
  if (sign === '♭') return '<path d="M-3 -13H-1.6V-2C6 -9 8 1 -3 6ZM-1.6 4Q5 -2 1 -3Q-1.6 -3 -1.6 0Z" fill-rule="evenodd"/>';
  if (sign === '♮') return '<path d="M-3.5 -10H-2V-4L3.5 -6V10H2V4L-3.5 6ZM-2 -1V3L2 1V-3Z" fill-rule="evenodd"/>';
  return '<path d="M-3 -9H-1.7V10H-3ZM1.7 -10H3V9H1.7ZM-5 -3L5 -6V-3L-5 0ZM-5 3L5 0V3L-5 6Z"/>';
}

function headsFor(part, altered) {
  // A tick label has no written notehead. It cannot change the accidental
  // the reader has actually seen on that line or space.
  if (part.custom) return { heads: [], padding: 20, inkRight: 20 };
  // Duplicated pitches share one notehead. Keep every physical note in
  // the accessible label, selection and project. Seconds straddle the stem.
  const pitches = [...new Map(part.pitches.map(p => [p.position + p.signs, p])).values()];
  pitches.sort((a, b) => a.position - b.position || a.signs.localeCompare(b.signs));
  const up = pitches.length && pitches[0].position + pitches.at(-1).position < 8;
  if (!up) pitches.reverse();
  const columns = [], lanes = [];
  const chromatic = new Map();
  for (const p of pitches) {
    if (!chromatic.has(p.position)) chromatic.set(p.position, p.signs);
    else chromatic.set(p.position, 'mixed');
  }
  const heads = pitches.map(p => {
    // Chords may contain both a natural and an altered note on one line.
    // Always spell out both, independently of physical string order.
    const changed = (altered.get(p.position) ?? '') !== p.signs || chromatic.get(p.position) === 'mixed';
    const sign = changed ? p.signs || '♮' : '';
    const y = 40 - 5 * p.position;
    // Two alternating sides suffice for ordinary seconds. An altered
    // unison plus another second can need three or more independent lanes.
    let slot = 0;
    while (slot < lanes.length && Math.abs(lanes[slot] - y) < 10) slot++;
    lanes[slot] = y;
    const dx = slot * (part.base === 1 ? 16 : 13) * (up ? 1 : -1);
    let lane = 0;
    if (sign) {
      // Stagger accidentals close enough to touch, allowing double signs.
      while (columns[lane] && Math.abs(columns[lane].y - y) < 25) lane++;
      columns[lane] = { y, width: Math.max(columns[lane]?.width ?? 0, sign.length * 11 + 2) };
    }
    return { y, dx, sign, lane };
  });
  for (const [position, signs] of chromatic) altered.set(position, signs);
  const left = Math.min(0, ...heads.map(h => h.dx)) - 10;
  const right = Math.max(0, ...heads.map(h => h.dx)) + 10;
  let edge = left;
  for (const column of columns) {
    column.right = edge;
    edge -= column.width;
  }
  for (const h of heads) if (h.sign) h.signX = columns[h.lane].right - 6;
  let inkRight = right;
  if (part.dotted) {
    // Keep each dot level with its note or in an adjacent space. A
    // tightly packed chord must not push dots far beyond the staff.
    const used = new Set();
    for (const h of heads.filter(h => h.y % 10).concat(heads.filter(h => !(h.y % 10)))) {
      const ys = h.y % 10 ? [h.y] : [h.y - 5, h.y + 5];
      let x = right + 3;
      while (ys.every(y => used.has(x + ',' + y))) x += 6;
      h.dotY = ys.find(y => !used.has(x + ',' + y));
      h.dotX = x;
      used.add(x + ',' + h.dotY);
      inkRight = Math.max(inkRight, x + 2);
    }
  }
  return { heads, up, left, right, inkRight, padding: -edge };
}

function rest(base) {
  if (base === 1 || base === 2) {
    return `<rect x="-7" y="${base === 1 ? 10 : 15}" width="14" height="5"/>`;
  }
  if (base === 4) return '<path d="M-4 3L5 15Q-2 19 5 29Q-7 22 0 36Q-12 25 1 25L-5 17L0 12Z"/>';
  const count = Math.log2(base) - 2;
  const top = 13 - (count - 1) * 5;
  let flags = line(6, top - 2, 1 - count * 2, top + 8 * count + 9, 1.6);
  for (let i = 0; i < count; i++) {
    const x = 5 - i * 2, y = top + i * 8;
    flags += dot(x - 9, y, 2.8) + `<path d="M${x} ${y - 2}q-3 5 -10 3q5 5 10 0Z"/>`;
  }
  return flags;
}

function notes(symbol) {
  const { base, heads, up, left, right, dotted } = symbol;
  const direction = up ? -1 : 1;
  const first = heads[0].y, last = heads.at(-1).y;
  const endY = last + direction * (32 + Math.max(0, Math.log2(base) - 4) * 6);
  const x = up ? 5.5 : -5.5;
  let ink = '';
  for (let y = -10; y >= Math.min(first, last); y -= 10) ink += line(left, y, right, y, 1.3);
  for (let y = 50; y <= Math.max(first, last); y += 10) ink += line(left, y, right, y, 1.3);
  if (base !== 1) {
    ink += line(x, first, x, endY, 1.5);
    for (let i = 0; i < Math.log2(base) - 2; i++) {
      const y = endY - i * direction * 7;
      ink += `<path transform="translate(${x} ${y}) scale(1 ${-direction})" d="M0 0C1 7 15 9 8 22C11 10 3 13 0 6Z"/>`;
    }
  }
  for (const h of heads) {
    const dx = h.dx, y = h.y;
    for (let i = 0; i < h.sign.length; i++) {
      ink += `<g data-accidental="${h.sign[i]}" transform="translate(${h.signX - 11 * i} ${y})">${accidental(h.sign[i])}</g>`;
    }
    ink += `<ellipse cx="${dx}" cy="${y}" rx="${base === 1 ? 7.5 : 6.4}" ry="4.65" transform="rotate(-19 ${dx} ${y})"/>`;
    if (base <= 2) ink += `<ellipse cx="${dx}" cy="${y}" rx="4.4" ry="2.4" fill="var(--score-paper)" transform="rotate(${base === 1 ? 50 : -30} ${dx} ${y})"/>`;
    if (dotted) ink += dot(h.dotX, h.dotY);
  }
  return ink;
}

function glyph(part) {
  if (part.custom) {
    return `<rect x="-20" y="10" width="40" height="20" rx="4" fill="var(--score-paper)"/>${text(0,24,part.ticks + 't')}`;
  }
  if (part.heads.length) return notes(part);
  return rest(part.base) + (part.dotted ? dot(12, 15) : '');
}

// A row is one printed system or the entire scrolling screen. Measurement
// and drawing use the same centers for noteheads, tab and hit targets.
const HEADER = 67, STRING_GAP = 18;

function measure(plan, source, start, limit) {
  let x = HEADER, barBreak = 0, beatBreak = 0, stepBreak = 0;
  const altered = new Map(), row = [];
  // A line break can fall inside a bar. Restate any earlier alteration on
  // its next use, including a natural that cancels it on this new line.
  const seen = new Set();
  for (let i = start - 1; i >= 0 && source[i].bar === source[start].bar; i--) {
    if (source[i].custom) continue;
    for (const p of source[i].pitches) if (!seen.has(p.position) && p.signs) altered.set(p.position, 'reminder');
    for (const p of source[i].pitches) seen.add(p.position);
  }
  for (let i = start; i < source.length;) {
    const first = source[i];
    // Never cut a bracket at a system break. At the edges of a selected
    // passage, use individual 3:2 labels if only part of a group remains.
    const group = first.group && first.group <= source.length - i ? first.group : 1;
    const before = row.length;
    for (let n = 0; n < group; n++) {
      const part = source[i++];
      const barline = part.start % plan.barTicks === 0;
      if (barline) altered.clear();
      const shape = headsFor(part, altered);
      const startX = x;
      const half = Math.max(25, Math.round(19 + Math.sqrt(part.ticks)));
      const center = x + Math.max(half, shape.padding + (part.tieIn ? 15 : 5));
      x = center + Math.max(half, shape.inkRight + (part.tieOut ? 16 : part.base >= 8 ? 12 : 7));
      row.push({ ...part, ...shape, group: n === 0 && part.triplet ? group : 0, startX, center, endX: x, barline });
    }
    if (x + 7 > limit && before) {
      // Prefer a complete measure, then a complete beat if it would
      // leave too much empty paper. A very dense group can scale to fit.
      return row.slice(0, barBreak || beatBreak || stepBreak || before);
    }
    if (x > limit * 0.54 && row.at(-1).index !== source[i]?.index) {
      stepBreak = row.length;
      const end = row.at(-1).start + row.at(-1).ticks;
      if (end % plan.barTicks === 0) barBreak = row.length;
      else if (end % plan.beatTicks === 0) beatBreak = row.length;
    }
  }
  return row;
}

function tabLines(plan, parts, y, x, final) {
  const endY = y + (plan.strings.length - 1) * STRING_GAP;
  let labels = '', ink = '';
  for (const string of plan.strings) {
    const lineY = y + (string.number - 1) * STRING_GAP;
    labels += text(13, lineY + 4, string.number) + text(42, lineY + 4, string.name, 13);
    ink += line(HEADER, lineY, x + (final ? 3 : 0), lineY, .8);
  }
  for (const p of parts) {
    if (p.barline || p === parts[0]) ink += line(p.startX, y - 4, p.startX, endY + 4, 1.4);
    for (const note of plan.events[p.index].tab) {
      const yy = y + (note.string - 1) * STRING_GAP;
      const fret = p.tieIn ? `(${note.fret})` : String(note.fret);
      const w = 7 + fret.length * 8;
      ink += `<g data-tab-string="${note.string}" data-tab-step="${p.index + 1}">` +
        `<rect x="${p.center - w/2}" y="${yy - 8}" width="${w}" height="16" fill="var(--score-paper)"/>` +
        text(p.center, yy + 5, fret, 15) + '</g>';
    }
  }
  ink += line(x, y - 4, x, endY + 4, 1.4);
  if (final) ink += line(x + 4, y - 4, x + 4, endY + 4, 3.2);
  return { labels, ink, bottom: endY + 12 };
}

function ties(p, x1, x2) {
  const d = p.up ? 1 : -1;
  let ink = '';
  for (const y0 of new Set(p.heads.map(h => h.y))) {
    const y = y0 + d * 3;
    ink += `<path data-tie="" fill="none" stroke="currentColor" stroke-width="1.5" d="M${x1} ${y}Q${(x1+x2)/2} ${y+10*d} ${x2} ${y}"/>`;
  }
  return ink;
}

function drawRow(plan, parts, { tab, printWidth, final = true }) {
  const x = parts.at(-1)?.endX ?? HEADER;
  let top = -20, bottom = 78;
  for (const p of parts) {
    for (const h of p.heads) {
      top = Math.min(top, h.y - (p.up ? 52 : 18));
      bottom = Math.max(bottom, h.y + (p.up ? 18 : 50));
    }
  }
  const hasTuplets = parts.some(p => p.triplet);
  const staff = end => [0, 10, 20, 30, 40].map(y => line(0, y, end, y, .9)).join('');
  const [beats, unit] = plan.meter.split('/');
  let head = clef(plan.bass) + text(52, 18, beats, 19) + text(52, 37, unit, 19);
  let ink = staff(x + (final ? 3 : 0));
  const spans = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i], next = parts[i + 1];
    if (!spans[p.index]) spans[p.index] = { left: p.startX };
    spans[p.index].width = p.endX - spans[p.index].left;
    if (p.barline && i) ink += line(p.startX, 0, p.startX, 40, 1.7);
    ink += `<g data-staff-step="${p.index + 1}" transform="translate(${p.center} 0)">${glyph(p)}</g>`;
    if (p.group) {
      const l = p.startX + 5, r = parts[i + p.group - 1].endX - 5, mid = (l + r) / 2;
      const label = p.group === 1 ? '3:2' : '3', gap = p.group === 1 ? 12 : 7;
      ink += line(l, top, mid - gap, top) + line(l, top, l, top + 5) +
        line(mid + gap, top, r, top) + line(r, top, r, top + 5) + text(mid, top + 4, label);
    }
    if (p.tieIn && !i && !p.custom) ink += ties(p, HEADER, p.center - p.padding + 1);
    if (p.tieOut && !p.custom && !next?.custom)
      ink += ties(p, p.center + p.inkRight, next ? next.center - next.padding + 1 : x - 1);
  }
  ink += line(x, 0, x, 40, 1.4);
  if (final) ink += line(x + 4, 0, x + 4, 40, 3.2);
  if (tab) {
    const rows = tabLines(plan, parts, bottom + 12, x, final);
    bottom = rows.bottom;
    ink += `<g class="score-tab-numbers">${rows.ink}</g>`;
    head += `<g class="score-tab-numbers">${rows.labels}</g>`;
  }
  let y = top - (hasTuplets ? 10 : 2);
  if (printWidth) {
    y -= 18;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!i || parts[i-1].index !== p.index) ink += text(p.center, y + 12, p.index + 1, 13);
    }
  }
  const width = Math.max(x + 7, printWidth ?? 0), height = bottom - y + 3;
  const svgTag = w => `<svg aria-hidden="true" focusable="false" width="${w}" height="${height}" viewBox="0 ${y} ${w} ${height}" fill="currentColor">`;
  const svg = svgTag(width) + ink + head + '</svg>';
  const sticky = tab && !printWidth ? svgTag(HEADER) + staff(HEADER) + head + '</svg>' : '';
  return { width, spans, svg, sticky };
}

export function staffLayout(plan, { tab = false } = {}) {
  return drawRow(plan, measure(plan, plan.parts, 0, Infinity), { tab });
}

export function printSystems(plan, { range, tab = true, printWidth = 690 } = {}) {
  const source = plan.parts.filter(p => !range || p.index + 1 >= range.min && p.index + 1 <= range.max);
  const systems = [];
  for (let i = 0; i < source.length;) {
    const parts = measure(plan, source, i, printWidth);
    i += parts.length;
    // Distribute spare space across complete systems without stretching
    // symbols. The final short line can end naturally at its last step.
    if (i < source.length) {
      const gap = Math.max(0, printWidth - 7 - parts.at(-1).endX) / parts.length;
      parts.forEach((p, n) => {
        p.startX += Math.round(n * gap);
        p.center += Math.round((n + .5) * gap);
        p.endX += Math.round((n + 1) * gap);
      });
    }
    const { svg } = drawRow(plan, parts, { tab, printWidth, final: i === source.length });
    systems.push({ first: parts[0], last: parts.at(-1), svg, custom: parts.filter(p => p.custom) });
  }
  return systems;
}
