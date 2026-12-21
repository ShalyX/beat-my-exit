// Pure private reputation counters across consecutive completed games.

const countOf = (value) =>
  Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

// A hold is a 30s exit on a tape that earlier beat both its start and its close.
function heldToClose(quotes, row) {
  if (!row || row.t !== 30 || !Array.isArray(quotes) || quotes.length < 2) {
    return false;
  }
  const start = quotes[0];
  const close = quotes[quotes.length - 1];
  for (let tick = 1; tick < quotes.length - 1; tick++) {
    if (quotes[tick] > start && quotes[tick] > close) return true;
  }
  return false;
}

// A low is a manual exit in the bottom tenth of the full, non-flat min-max range.
function soldLow(quotes, row) {
  if (!row || !(row.t < 30) || !Array.isArray(quotes) || !quotes.length) {
    return false;
  }
  let min = quotes[0];
  let max = quotes[0];
  for (const quote of quotes) {
    if (quote < min) min = quote;
    if (quote > max) max = quote;
  }
  if (!(max > min)) return false;
  return (row.q - min) * 10 <= max - min;
}

export function advance(previous, seats, legs, standings) {
  if (!Array.isArray(seats) || !Array.isArray(legs) || !Array.isArray(standings)) {
    return [];
  }

  // Finishers come from standings; their seat number identifies the seat entry.
  const finishers = new Map();
  for (const row of standings) {
    if (!row || !Number.isInteger(row.seat)) continue;
    const seat = seats[row.seat - 1];
    if (!seat || finishers.has(row.seat)) continue;
    finishers.set(row.seat, { seat: row.seat, rank: row.rank, who: seat.who });
  }
  if (finishers.size < 2) return [];

  let firsts = 0;
  let uniqueFirst = null;
  for (const finisher of finishers.values()) {
    if (finisher.rank === 1) {
      firsts++;
      uniqueFirst = finisher.seat;
    }
  }
  if (firsts !== 1) uniqueFirst = null;

  const prior = new Map();
  if (Array.isArray(previous)) {
    for (const stat of previous) {
      if (stat && stat.who !== null && stat.who !== undefined) {
        prior.set(stat.who, stat);
      }
    }
  }

  const needed = Math.floor(legs.length / 2) + 1;
  const result = [];
  for (let index = 0; index < seats.length; index++) {
    const seat = index + 1;
    const finisher = finishers.get(seat);
    if (!finisher) continue;

    const who = seats[index].who;
    let holdLegs = 0;
    let lowLegs = 0;
    for (const leg of legs) {
      const row = leg?.rows?.find((entry) => entry && entry.seat === seat);
      if (heldToClose(leg?.quotes, row)) holdLegs++;
      if (soldLow(leg?.quotes, row)) lowLegs++;
    }

    const old = prior.get(who);
    const wins = seat === uniqueFirst ? countOf(old?.wins) + 1 : 0;
    const holds = holdLegs >= needed ? countOf(old?.holds) + 1 : 0;
    const lows = lowLegs >= needed ? countOf(old?.lows) + 1 : 0;
    const title =
      wins >= 3 ? 'king' : holds >= 3 ? 'diamond' : lows >= 3 ? 'liquidity' : null;

    result.push({ who, seat, wins, holds, lows, title });
  }
  return result;
}
