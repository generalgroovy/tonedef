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
  // Duplicated pitches share one notehead. Keep every physical note in
  // the accessible label, selection and project. Seconds straddle the stem.
  const pitches = [...new Map(part.pitches.map(p => [p.position + p.signs, p])).values()];
  pitches.sort((a, b) => a.position - b.position);
  const up = pitches.length && pitches[0].position + pitches.at(-1).position < 8;
  if (!up) pitches.reverse();
  let previous, displaced = false;
  const columns = [];
  const chromatic = new Set(pitches.filter(p => p.signs).map(p => p.position));
  const heads = pitches.map(p => {
    // Chords may contain both a natural and an altered note on one line.
    // Always spell out both, independently of physical string order.
    const sign = p.signs || (altered.has(p.position) || chromatic.has(p.position) ? '♮' : '');
    if (chromatic.has(p.position)) altered.add(p.position);
    else altered.delete(p.position);
    const y = 40 - 5 * p.position;
    displaced = previous != null && Math.abs(y - previous) < 10 && !displaced;
    previous = y;
    const dx = displaced ? (up ? 12 : -12) : 0;
    let lane = 0;
    if (sign) {
      // Stagger accidentals close enough to touch, allowing double signs.
      while (columns[lane] && Math.abs(columns[lane].y - y) < 25) lane++;
      columns[lane] = { y, width: Math.max(columns[lane]?.width ?? 0, sign.length * 11) };
    }
    return { y, dx, sign, lane };
  });
  const left = Math.min(0, ...heads.map(h => h.dx)) - 10;
  const right = Math.max(0, ...heads.map(h => h.dx)) + 10;
  let edge = left;
  for (const column of columns) {
    column.right = edge;
    edge -= column.width;
  }
  for (const h of heads) if (h.sign) h.signX = columns[h.lane].right - 6;
  return { heads, up, left, right, padding: -edge };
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
  const dots = new Set();
  for (const h of heads) {
    const dx = h.dx, y = h.y;
    for (let i = 0; i < h.sign.length; i++) {
      ink += `<g transform="translate(${h.signX - 11 * i} ${y})">${accidental(h.sign[i])}</g>`;
    }
    ink += `<ellipse cx="${dx}" cy="${y}" rx="${base === 1 ? 7.5 : 6.4}" ry="4.65" transform="rotate(-19 ${dx} ${y})"/>`;
    if (base <= 2) ink += `<ellipse cx="${dx}" cy="${y}" rx="4.4" ry="2.4" fill="var(--score-paper)" transform="rotate(${base === 1 ? 50 : -30} ${dx} ${y})"/>`;
    if (dotted) {
      let dotY = y % 10 ? y : y - 5;
      while (dots.has(dotY)) dotY += direction * 10;
      ink += dot(right + 3, dotY);
      dots.add(dotY);
    }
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

export function staffLayout(plan) {
  let x = 67, top = -20, bottom = 78;
  const altered = new Set();
  const parts = plan.parts.map(part => {
    const barline = part.start % plan.barTicks === 0;
    if (barline) altered.clear();
    const shape = headsFor(part, altered);
    for (const h of shape.heads) {
      top = Math.min(top, h.y - (shape.up ? 50 : 18));
      bottom = Math.max(bottom, h.y + (shape.up ? 18 : 50));
    }
    const startX = x;
    const half = Math.max(25, Math.round(19 + Math.sqrt(part.ticks)));
    const center = x + Math.max(half, shape.padding + 5);
    x = center + Math.max(half, shape.right + (part.base >= 8 ? 12 : 7));
    return { ...part, ...shape, startX, center, endX: x, barline };
  });
  const hasTuplets = parts.some(p => p.triplet);
  let ink = [0, 10, 20, 30, 40].map(y => line(0, y, x + 3, y, 0.9)).join('') + clef(plan.bass);
  const [beats, unit] = plan.meter.split('/');
  ink += text(52, 18, beats, 19) + text(52, 37, unit, 19);
  const spans = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i], next = parts[i + 1];
    if (!spans[p.index]) spans[p.index] = { left: p.startX };
    spans[p.index].width = p.endX - spans[p.index].left;
    if (p.barline && i) ink += line(p.startX, 0, p.startX, 40, 1.7);
    ink += `<g transform="translate(${p.center} 0)">${glyph(p)}</g>`;
    if (p.group) {
      const l = p.startX + 5, r = parts[i + p.group - 1].endX - 5, mid = (l + r) / 2;
      const label = p.group === 1 ? '3:2' : '3', gap = p.group === 1 ? 12 : 7;
      ink += line(l, top, mid - gap, top) + line(l, top, l, top + 5) +
        line(mid + gap, top, r, top) + line(r, top, r, top + 5) + text(mid, top + 4, label);
    }
    if (p.tieOut && !p.custom && !next.custom) {
      for (const head of p.heads) {
        const d = p.up ? 1 : -1;
        const x1 = p.center + p.right - 4, x2 = next.center - next.padding + 1;
        const y = head.y + d * 3;
        ink += `<path fill="none" stroke="currentColor" stroke-width="1.5" d="M${x1} ${y}Q${(x1+x2)/2} ${y+10*d} ${x2} ${y}"/>`;
      }
    }
  }
  ink += line(x, 0, x, 40, 1.4) + line(x + 4, 0, x + 4, 40, 3.2);
  const width = x + 7, y = top - (hasTuplets ? 10 : 2), height = bottom - y + 3;
  const svg = `<svg aria-hidden="true" focusable="false" width="${width}" height="${height}" viewBox="0 ${y} ${width} ${height}" fill="currentColor">${ink}</svg>`;
  return { width, spans, svg };
}
