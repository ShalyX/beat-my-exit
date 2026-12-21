import { use, heads, shades, svg } from './art.js';
import { cast, points } from './round.js';

// A single graphic for both the interactive board and the exported result.
export function chart(round, width, height) {
  const { sold, quotes, tick, closed: end } = round;
  const fmt = (t) => points(quotes[t]);
  const w = Math.max(200, width),
    h = Math.max(140, height),
    L = end ? 22 : 35,
    R = end ? 22 : 20,
    T = end ? (w > 560 ? 64 : 54) : 16,
    B = h - (end ? (w > 560 ? 61 : 52) : 30),
    pw = w - L - R,
    ph = B - T;
  const X = (t) => L + (t * pw) / 30,
    Y = (t) => T + ((13000 - quotes[t]) * ph) / 4000,
    at = (t) => `${X(t).toFixed(2)},${Y(t).toFixed(2)}`;
  const lineInk = '#2449bc',
    muted = '#655f58',
    fg = '#191521',
    pen = '#e12822',
    bg = '#fffdf6';
  let s = `<defs><pattern id="hatch" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(35)"><path d="M0 0V7" stroke="${lineInk}" stroke-width="2"/></pattern></defs>`;
  for (let i = 0; i < 5; i++) {
    const y = T + (ph * i) / 4;
    s += `<path d="M${L} ${y}H${w - R}" stroke="${muted}" opacity="${i === 3 ? 0.63 : 0.22}" ${i === 3 ? 'stroke-dasharray="4 5"' : ''}/>`;
    if (!end)
      s += `<text fill="${muted}" x="${L - 8}" y="${y + 4}" text-anchor="end" font-size="12">${130 - 10 * i}</text>`;
  }
  for (let t = 0; t <= 30; t += 5) {
    const x = X(t);
    s += `<path d="M${x} ${T}V${B}" stroke="${muted}" opacity=".15"/>`;
    if (!end && (t % 10 === 0 || w > 500))
      s += `<text x="${x}" y="${h - 8}" font-size="12" text-anchor="middle" fill="${muted}">${t}s</text>`;
  }
  const tail = quotes
    .slice(0, tick + 1)
    .map((_, i) => at(i))
    .join(' ');
  s += `<polygon points="${L},${B} ${tail} ${X(tick)},${B}" fill="url(#hatch)" opacity=".16"/><polyline points="${tail}" fill="none" stroke="${lineInk}" stroke-width="${end ? 3.2 : 4.2}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const dot = (t, c, r = 5) =>
    `<circle cx="${X(t)}" cy="${Y(t)}" r="${r}" fill="${c}" stroke="${bg}" stroke-width="2.4"/>`;
  if (!end) {
    s += `<path d="M${X(tick)} ${T}V${B}" stroke="${lineInk}" stroke-width="1.25" opacity=".55" stroke-dasharray="4 4"/>${dot(tick, lineInk, 7)}`;
  }
  if (sold !== null) {
    const x = X(sold),
      y = Y(sold);
    s +=
      dot(sold, pen, 5.5) +
      `<g color="${pen}" transform="translate(${x} ${y}) rotate(-9)"><path class="myink" d="M10 -12C-3 -17 -23 -8 -19 4S8 19 18 6 6 -19 -12 -8" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" fill="none"/></g>`;
  }
  if (end) {
    const size = w < 405 ? 24 : w < 560 ? 28 : 34;
    const avg = (t, n) => `${n}, ${t} seconds, ${fmt(t)} points`;
    const seen = [];
    let tag = '';
    const order = [...cast, ['You', sold]];
    for (let [name, t] of order) {
      const me = name === 'You',
        x = X(t),
        y = Y(t),
        dy = name === 'Kenny' || me ? 1 : -1;
      const tx = Math.max(26, Math.min(w - 26, x)),
        baseY = dy < 0 ? size / 2 + 9 : h - size / 2 - 21;
      let cy = baseY,
        cx = tx;
      if (me) {
        // Slide the player's pin to the nearest clear label slot, not a fixed jump.
        let best = Infinity;
        for (const lane of [h - size / 2 - 21, size / 2 + 9]) {
          for (let trial = 23; trial <= w - 23; trial++) {
            const cost = Math.abs(trial - tx) + (lane < y ? 6 : 0);
            if (
              cost >= best ||
              seen.some(([sx, sy]) => Math.abs(sx - trial) < 46 && Math.abs(sy - lane) < 44)
            )
              continue;
            cx = trial;
            cy = lane;
            best = cost;
          }
        }
      }
      seen.push([cx, cy]);
      const c = me ? pen : fg,
        id = 'crop' + name;
      s += `<path d="M${x} ${y + (cy < y ? -1 : 1) * (me ? 13 : 5)} L${cx} ${cy + (cy < y ? 1 : -1) * (size / 2 + 1)}" fill="none" stroke="${c}" stroke-width="${me ? 2 : 1.3}" ${me ? '' : 'stroke-dasharray="3 3"'}/>`;
      if (!me && t !== sold) s += dot(t, fg, 4.7);
      tag += `<g data-pin="${name}" transform="translate(${cx} ${cy})"><title>${avg(t, name)}</title><defs><clipPath id="${id}"><circle r="${size / 2}"/></clipPath></defs><circle r="${size / 2 + 1.5}" fill="${c}"/><g clip-path="url(#${id})"><circle r="${size / 2}" fill="${shades[name]}"/>${use(heads[name], `translate(${-size / 2} ${-size / 2}) scale(${size / 247})`)}</g><text text-anchor="middle" fill="${me ? '#b81722' : fg}" stroke="${bg}" paint-order="stroke" stroke-width="4" font-weight="700" font-size="${w > 410 ? 13 : 11.5}" y="${size / 2 + (cy < y ? 13 : 11)}">${name}</text></g>`;
    }
    s += tag;
  }
  return svg(
    `0 0 ${w} ${h}`,
    s,
    'graph',
    end
      ? 'Exit chart. Exact times and points in the group results.'
      : `Current price ${fmt(tick)} points at ${tick} seconds${sold !== null ? `, sold at ${fmt(sold)}` : ''}`,
  );
}
