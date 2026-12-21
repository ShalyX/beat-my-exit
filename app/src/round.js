// Offline story only. These are fictional exit times, not multiplayer submissions.
export const cast = [
  ['Dami', 6],
  ['Timi', 15],
  ['Kenny', 21],
  ['Zee', 27],
];
const CLOSE = 30;
export const points = (hundredths) => (hundredths / 100).toFixed(2);

// Read the checked-in sample at build time, not a separate copy of the price series.
export function parseTape(csv) {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  if (header !== 'utc_minute,close_usd,simulated_points_start_100' || rows.length !== CLOSE + 1)
    throw new Error('Expected 31 historical minute closes');
  const first = Number(rows[0].split(',')[1]);
  return rows.map((line, i) => {
    const [time, raw, normalized, ...rest] = line.split(',');
    const price = Number(raw);
    if (
      rest.length ||
      Date.parse(time) !== Date.UTC(2026, 11, 17, 13, 29 + i) ||
      !Number.isFinite(price) ||
      price <= 0
    )
      throw new Error(`Bad historical record at ${i}s`);
    const q = Math.round((price * 10000) / first);
    if (!Number.isSafeInteger(q) || String(normalized) !== points(q))
      throw new Error(`Bad normalized price at ${i}s`);
    return q;
  });
}

export function start(quotes, startAt) {
  if (
    !Array.isArray(quotes) ||
    quotes.length !== CLOSE + 1 ||
    quotes[0] !== 10000 ||
    quotes.some((p) => !Number.isSafeInteger(p) || p < 9000 || p > 13000)
  )
    throw new Error('This story chart is unavailable.');
  return { quotes, startAt, tick: 0, sold: null, auto: false, closed: false };
}

// Use the same elapsed time on input, timer wake-up and return from a hidden tab.
export function advance(state, now, skip = false) {
  if (state.closed) return;
  const elapsed = Math.floor((now - state.startAt) / 1000);
  if (elapsed >= CLOSE || (skip && state.sold !== null)) {
    state.tick = CLOSE;
    state.auto = state.sold === null;
    state.sold ??= CLOSE;
    state.closed = true;
  } else state.tick = Math.max(state.tick, elapsed);
}
export function sell(state, now) {
  advance(state, now);
  if (state.closed || state.sold !== null) return false;
  state.sold = state.tick;
  return true;
}
export function grade(state) {
  if (!state.closed) throw new Error('Exits stay hidden until the story ends');
  const { sold, quotes } = state;
  const all = [...cast, ['You', sold]]
    .map(([name, t]) => ({ name, t, q: quotes[t] }))
    .sort((a, b) => b.q - a.q);
  const score = quotes[sold];
  const unique = all.filter((e) => e.q === score).length === 1;
  const rank = 1 + all.filter((e) => e.q > score).length;
  const margin = score - all.find((e) => e.name === 'Timi').q;
  const pair = margin === 0 ? 'You tied Timi.' : margin > 0 ? 'You beat Timi.' : 'Timi beat you.';
  const last = all.at(-1).q === all.at(-2).q ? '' : all.at(-1).name;
  return { all, rank, unique, margin, pair, last };
}

// Ranks are for this five-person story, not a percent or a place gained by tiebreak.
export function rankLabel(rank, unique) {
  return unique ? `Rank ${rank} of 5` : `Tied for ${['1st', '2nd', '3rd', '4th', '5th'][rank - 1]}`;
}
