import assert from 'node:assert/strict';
import test from 'node:test';
import { advance } from '../server/reputation.mjs';
import { standings as seriesStandings } from '../server/series.mjs';

const SEATS = [
  { who: 'who-ada', name: 'Ada' },
  { who: 'who-bo', name: 'Bo' },
  { who: 'who-cy', name: 'Cy' },
];

const tape = (changes = {}, base = 10000) => {
  const quotes = Array(31).fill(base);
  for (const [tick, value] of Object.entries(changes)) quotes[Number(tick)] = value;
  return quotes;
};

function scoredLeg(quotes, exits, seats = SEATS, names) {
  const pairs = Array.isArray(exits)
    ? exits.map((t, index) => [index + 1, t])
    : Object.entries(exits).map(([seat, t]) => [Number(seat), t]);
  const rows = pairs
    .filter(([, t]) => t !== null && t !== undefined)
    .map(([seat, t]) => ({
      name: names?.[seat] ?? seats[seat - 1]?.name ?? `P${seat}`,
      seat,
      t,
      q: quotes[t],
    }));
  rows.sort((a, b) => b.q - a.q || a.seat - b.seat);
  for (const row of rows) row.rank = 1 + rows.findIndex((other) => other.q === row.q);
  return { pair: 'TEST/SOL', source: 1700000000, quotes: [...quotes], rows };
}

function quick(quotes, exits, seats = SEATS, names) {
  const leg = scoredLeg(quotes, exits, seats, names);
  return { legs: [leg], standings: leg.rows };
}

function gauntlet(specs, seats = SEATS) {
  const legs = specs.map(({ quotes, exits }) => scoredLeg(quotes, exits, seats));
  return { legs, standings: seriesStandings(legs.map((leg) => leg.rows)) };
}

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

const flatTape = tape();
const slopeTape = tape({ 5: 10200, 10: 10100, 30: 9900 });
// Start 10000, peak 10100 at 5s, close 9900: the peak beats both start and close.
const holdTape = tape({ 5: 10100, 30: 9900 });
// Start 10000, min 9000, close/max 11000. Bottom 10% ends at 9200.
const lowTape = tape({ 1: 9050, 10: 9000, 30: 11000 });
const boundaryLowTape = tape({ 1: 9200, 10: 9000, 30: 11000 });
const aboveLowTape = tape({ 1: 9201, 10: 9000, 30: 11000 });
// Peak 11200 beats start 10000 and close 11000; seat 2's 9000 at 6s is a low.
const winHoldTape = tape({ 5: 11200, 6: 9000, 30: 11000 });
// Seat 1's 9300 at 2s is in the bottom 10% of 9000..13000 and still beats 9000.
const winLowTape = tape({ 1: 9000, 2: 9300, 20: 13000, 30: 12000 });

test('quick game increments a unique first and returns only finishers in seat order', () => {
  const { legs, standings } = quick(slopeTape, { 1: 5, 2: 10 });

  assert.deepEqual(advance(undefined, SEATS, legs, standings), [
    { who: 'who-ada', seat: 1, wins: 1, holds: 0, lows: 0, title: null },
    { who: 'who-bo', seat: 2, wins: 0, holds: 0, lows: 0, title: null },
  ]);
});

test('fewer than two finishers returns an empty list even with prior stats', () => {
  const previous = [
    { who: 'who-bo', seat: 2, wins: 2, holds: 0, lows: 0, title: null },
  ];

  const one = quick(slopeTape, { 2: 5 });
  assert.deepEqual(advance(previous, SEATS, one.legs, one.standings), []);

  const none = quick(slopeTape, {});
  assert.deepEqual(advance(previous, SEATS, none.legs, none.standings), []);

  const soloGauntlet = gauntlet([
    { quotes: slopeTape, exits: { 1: 5 } },
    { quotes: slopeTape, exits: { 1: 5 } },
    { quotes: slopeTape, exits: { 1: 5 } },
  ]);
  assert.deepEqual(
    advance(undefined, SEATS, soloGauntlet.legs, soloGauntlet.standings),
    [],
  );
});

test('a shared first resets wins while a unique first with a tied second still increments', () => {
  const tied = quick(flatTape, { 1: 5, 2: 10 });
  assert.deepEqual(
    tied.standings.map((row) => row.rank),
    [1, 1],
  );
  const previous = [
    { who: 'who-ada', seat: 1, wins: 2, holds: 0, lows: 0, title: null },
    { who: 'who-bo', seat: 2, wins: 1, holds: 0, lows: 0, title: null },
  ];
  assert.deepEqual(advance(previous, SEATS, tied.legs, tied.standings), [
    { who: 'who-ada', seat: 1, wins: 0, holds: 0, lows: 0, title: null },
    { who: 'who-bo', seat: 2, wins: 0, holds: 0, lows: 0, title: null },
  ]);

  const unique = quick(slopeTape, { 1: 5, 2: 10, 3: 10 });
  assert.deepEqual(
    unique.standings.map((row) => row.rank),
    [1, 2, 2],
  );
  const priorOne = [
    { who: 'who-ada', seat: 1, wins: 1, holds: 0, lows: 0, title: null },
  ];
  assert.deepEqual(advance(priorOne, SEATS, unique.legs, unique.standings), [
    { who: 'who-ada', seat: 1, wins: 2, holds: 0, lows: 0, title: null },
    { who: 'who-bo', seat: 2, wins: 0, holds: 0, lows: 0, title: null },
    { who: 'who-cy', seat: 3, wins: 0, holds: 0, lows: 0, title: null },
  ]);
});

test('holds require exit at 30s and an earlier quote strictly above both start and close', () => {
  const held = quick(holdTape, { 1: 30, 2: 0 });
  const heldResult = advance(undefined, SEATS, held.legs, held.standings);
  assert.equal(heldResult[0].holds, 1);
  assert.equal(heldResult[0].wins, 0);
  assert.equal(heldResult[1].holds, 0);

  const rejected = [
    tape({ 5: 10100, 30: 10100 }), // peak merely equals close
    tape({ 5: 10100, 30: 10500 }), // peak beats start, but close is higher than the peak
    tape({ 30: 9500 }), // never above start
  ];
  for (const quotes of rejected) {
    const game = quick(quotes, { 1: 30, 2: 0 });
    const [first] = advance(undefined, SEATS, game.legs, game.standings);
    assert.equal(first.holds, 0);
  }

  const sold = quick(holdTape, { 1: 6, 2: 0 });
  const soldResult = advance(undefined, SEATS, sold.legs, sold.standings);
  assert.equal(soldResult[0].holds, 0);
});

test('holds need a strict majority of legs in a gauntlet and increment once per game', () => {
  const majority = gauntlet([
    { quotes: holdTape, exits: { 1: 30, 2: 0 } },
    { quotes: holdTape, exits: { 1: 30, 2: 0 } },
    { quotes: holdTape, exits: { 1: 6, 2: 0 } },
  ]);
  const first = advance(undefined, SEATS, majority.legs, majority.standings);
  assert.equal(first[0].holds, 1);
  assert.equal(first[1].holds, 0);

  const minority = gauntlet([
    { quotes: holdTape, exits: { 1: 30, 2: 0 } },
    { quotes: holdTape, exits: { 1: 6, 2: 0 } },
    { quotes: holdTape, exits: { 1: 6, 2: 0 } },
  ]);
  const previous = [
    { who: 'who-ada', seat: 1, wins: 0, holds: 2, lows: 0, title: null },
  ];
  const reset = advance(previous, SEATS, minority.legs, minority.standings);
  assert.equal(reset[0].holds, 0);
});

test('lows count manual sells below the bottom tenth of the non-flat full range', () => {
  const qualifying = quick(lowTape, { 1: 1, 2: 0 });
  const result = advance(undefined, SEATS, qualifying.legs, qualifying.standings);
  assert.equal(result[0].lows, 1);
  assert.equal(result[0].holds, 0);
  assert.equal(result[1].lows, 0);

  const boundary = quick(boundaryLowTape, { 1: 1, 2: 0 });
  assert.equal(
    advance(undefined, SEATS, boundary.legs, boundary.standings)[0].lows,
    1,
  );

  const above = quick(aboveLowTape, { 1: 1, 2: 0 });
  assert.equal(
    advance(undefined, SEATS, above.legs, above.standings)[0].lows,
    0,
  );

  const late = quick(tape({ 29: 9000, 30: 11000 }), { 1: 29, 2: 0 });
  assert.equal(advance(undefined, SEATS, late.legs, late.standings)[0].lows, 1);

  const flat = quick(flatTape, { 1: 5, 2: 0 });
  assert.equal(advance(undefined, SEATS, flat.legs, flat.standings)[0].lows, 0);

  const auto = quick(tape({ 10: 9000, 30: 9000 }), { 1: 30, 2: 0 });
  assert.equal(advance(undefined, SEATS, auto.legs, auto.standings)[0].lows, 0);

  // At 1s the quote 9600 looks low so far, but the full range is 9000..11000.
  const fullRange = quick(tape({ 1: 9600, 10: 9000, 30: 11000 }), {
    1: 1,
    2: 0,
  });
  assert.equal(
    advance(undefined, SEATS, fullRange.legs, fullRange.standings)[0].lows,
    0,
  );
});

test('lows need a strict majority of legs in a gauntlet and reset when missed', () => {
  const majority = gauntlet([
    { quotes: lowTape, exits: { 1: 1, 2: 0 } },
    { quotes: lowTape, exits: { 1: 1, 2: 0 } },
    { quotes: lowTape, exits: { 1: 0, 2: 0 } },
  ]);
  const first = advance(undefined, SEATS, majority.legs, majority.standings);
  assert.equal(first[0].lows, 1);
  assert.equal(first[1].lows, 0);

  const minority = gauntlet([
    { quotes: lowTape, exits: { 1: 1, 2: 0 } },
    { quotes: lowTape, exits: { 1: 0, 2: 0 } },
    { quotes: lowTape, exits: { 1: 0, 2: 0 } },
  ]);
  const previous = [
    { who: 'who-ada', seat: 1, wins: 0, holds: 0, lows: 2, title: null },
  ];
  const reset = advance(previous, SEATS, minority.legs, minority.standings);
  assert.equal(reset[0].lows, 0);
});

test('counters count consecutive games, not legs', () => {
  const specs = [
    { quotes: slopeTape, exits: { 1: 5, 2: 10 } },
    { quotes: slopeTape, exits: { 1: 5, 2: 10 } },
    { quotes: slopeTape, exits: { 1: 5, 2: 10 } },
  ];
  let previous;
  for (let game = 1; game <= 3; game++) {
    const round = gauntlet(specs);
    const result = advance(previous, SEATS, round.legs, round.standings);
    assert.equal(result[0].wins, game);
    assert.equal(result[0].holds, 0);
    assert.equal(result[0].lows, 0);
    assert.equal(result[0].title, game === 3 ? 'king' : null);
    previous = result;
  }
});

test('each counter resets independently and king takes precedence', () => {
  // Seat 1 wins and holds; seat 2 sells a low. Prior: 2 wins, 2 holds, 2 lows.
  const game = quick(winHoldTape, { 1: 30, 2: 6 });
  const previous = [
    { who: 'who-ada', seat: 1, wins: 2, holds: 2, lows: 2, title: null },
  ];
  const result = advance(previous, SEATS, game.legs, game.standings);
  assert.deepEqual(result[0], {
    who: 'who-ada',
    seat: 1,
    wins: 3,
    holds: 3,
    lows: 0,
    title: 'king',
  });
  assert.equal(result[1].lows, 1);
  assert.equal(result[1].wins, 0);
  assert.equal(result[1].holds, 0);

  // Seat 1 wins and sells a low; holds reset. King outranks liquidity.
  const lowGame = quick(winLowTape, { 1: 2, 2: 1 });
  const priorLow = [
    { who: 'who-ada', seat: 1, wins: 2, holds: 2, lows: 2, title: null },
  ];
  const lowResult = advance(priorLow, SEATS, lowGame.legs, lowGame.standings);
  assert.deepEqual(lowResult[0], {
    who: 'who-ada',
    seat: 1,
    wins: 3,
    holds: 0,
    lows: 3,
    title: 'king',
  });
});

test('all titles appear at three and only at three, with king over diamond', () => {
  const winner = quick(slopeTape, { 1: 5, 2: 10 });
  assert.equal(
    advance(
      [{ who: 'who-ada', seat: 1, wins: 2, holds: 0, lows: 0, title: null }],
      SEATS,
      winner.legs,
      winner.standings,
    )[0].title,
    'king',
  );
  assert.equal(
    advance(
      [{ who: 'who-ada', seat: 1, wins: 1, holds: 0, lows: 0, title: null }],
      SEATS,
      winner.legs,
      winner.standings,
    )[0].title,
    null,
  );

  // Seat 2 wins, seat 1 holds: diamond for seat 1 at three holds.
  const holder = quick(holdTape, { 1: 30, 2: 0 });
  const diamond = advance(
    [{ who: 'who-ada', seat: 1, wins: 0, holds: 2, lows: 0, title: null }],
    SEATS,
    holder.legs,
    holder.standings,
  )[0];
  assert.deepEqual(diamond, {
    who: 'who-ada',
    seat: 1,
    wins: 0,
    holds: 3,
    lows: 0,
    title: 'diamond',
  });
  assert.equal(
    advance(
      [{ who: 'who-ada', seat: 1, wins: 0, holds: 1, lows: 0, title: null }],
      SEATS,
      holder.legs,
      holder.standings,
    )[0].title,
    null,
  );

  // Seat 2 wins, seat 1 sells a low: liquidity for seat 1 at three lows.
  const seller = quick(lowTape, { 1: 1, 2: 0 });
  const liquidity = advance(
    [{ who: 'who-ada', seat: 1, wins: 0, holds: 0, lows: 2, title: null }],
    SEATS,
    seller.legs,
    seller.standings,
  )[0];
  assert.deepEqual(liquidity, {
    who: 'who-ada',
    seat: 1,
    wins: 0,
    holds: 0,
    lows: 3,
    title: 'liquidity',
  });
  assert.equal(
    advance(
      [{ who: 'who-ada', seat: 1, wins: 0, holds: 0, lows: 1, title: null }],
      SEATS,
      seller.legs,
      seller.standings,
    )[0].title,
    null,
  );

  // A king who misses every counter loses the title and resets to zero.
  const missed = quick(slopeTape, { 1: 10, 2: 5 });
  const fallen = advance(
    [{ who: 'who-ada', seat: 1, wins: 3, holds: 0, lows: 0, title: 'king' }],
    SEATS,
    missed.legs,
    missed.standings,
  )[0];
  assert.deepEqual(fallen, {
    who: 'who-ada',
    seat: 1,
    wins: 0,
    holds: 0,
    lows: 0,
    title: null,
  });
});

test('matches prior stats by who through reordered seats, changed aliases, and swapped names', () => {
  const seats = [
    { who: 'who-b', name: 'Cy' },
    { who: 'who-a', name: 'Bo' },
    { who: 'who-new', name: 'Ada' },
  ];
  const previous = [
    { who: 'who-a', seat: 1, wins: 2, holds: 0, lows: 0, title: null },
    { who: 'who-b', seat: 2, wins: 0, holds: 2, lows: 0, title: null },
    { who: 'who-gone', seat: 3, wins: 2, holds: 0, lows: 0, title: null },
  ];
  // Row aliases deliberately do not line up with seats; seats are authoritative.
  const names = { 1: 'Bo', 2: 'Cy', 3: 'Ada' };
  const game = quick(slopeTape, { 1: 10, 2: 5, 3: 10 }, seats, names);
  assert.deepEqual(advance(previous, seats, game.legs, game.standings), [
    { who: 'who-b', seat: 1, wins: 0, holds: 0, lows: 0, title: null },
    { who: 'who-a', seat: 2, wins: 3, holds: 0, lows: 0, title: 'king' },
    { who: 'who-new', seat: 3, wins: 0, holds: 0, lows: 0, title: null },
  ]);
});

test('absent players are omitted and their streak does not survive to a later game', () => {
  const previous = [
    { who: 'who-ada', seat: 1, wins: 2, holds: 0, lows: 0, title: null },
    { who: 'who-bo', seat: 2, wins: 1, holds: 0, lows: 0, title: null },
  ];
  const withoutAda = quick(slopeTape, { 2: 5, 3: 10 });
  const afterAbsent = advance(
    previous,
    SEATS,
    withoutAda.legs,
    withoutAda.standings,
  );
  assert.deepEqual(afterAbsent, [
    { who: 'who-bo', seat: 2, wins: 2, holds: 0, lows: 0, title: null },
    { who: 'who-cy', seat: 3, wins: 0, holds: 0, lows: 0, title: null },
  ]);

  const adaReturns = quick(slopeTape, { 1: 5, 2: 10, 3: 10 });
  const next = advance(
    afterAbsent,
    SEATS,
    adaReturns.legs,
    adaReturns.standings,
  );
  assert.equal(next[0].who, 'who-ada');
  assert.equal(next[0].wins, 1);
});

test('does not mutate any input', () => {
  const game = gauntlet([
    { quotes: winHoldTape, exits: { 1: 30, 2: 6 } },
    { quotes: holdTape, exits: { 1: 30, 2: 0 } },
    { quotes: lowTape, exits: { 1: 1, 2: 0 } },
  ]);
  const previous = freeze([
    { who: 'who-ada', seat: 1, wins: 1, holds: 1, lows: 1, title: null },
  ]);
  const seats = freeze(SEATS.map((seat) => ({ ...seat })));
  freeze(game.legs);
  freeze(game.standings);
  const before = JSON.stringify({ previous, seats, game });

  const result = advance(previous, seats, game.legs, game.standings);

  assert.equal(JSON.stringify({ previous, seats, game }), before);
  assert.equal(result.length, 2);
  assert.notEqual(result[0], previous[0]);
});
