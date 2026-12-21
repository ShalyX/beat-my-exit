import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outcome } from '../src/group-outcome.js';

const FIELDS = ['heading', 'rank', 'caption', 'exit', 'cardTitle'];
const row = (name, t, q, seat, rank) => ({ name, t, q, seat, rank });

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function resultView(name, rows, extra = {}) {
  return freeze({
    state: 'result',
    name,
    auto: false,
    sold: rows.find((entry) => entry.name === name)?.t ?? null,
    tick: 30,
    rows,
    ...extra,
  });
}

test('returns exactly the five shared outcome strings without mutating the view', () => {
  const view = resultView('Ada', [
    row('Ada', 12, 11234, 1, 1),
    row('Bola', 18, 10984, 2, 2),
    row('Cat', 25, 10100, 3, 3),
  ]);
  const before = JSON.stringify(view);
  const first = outcome(view);
  const second = outcome(view);

  assert.deepEqual(Object.keys(first), FIELDS);
  for (const key of FIELDS) assert.equal(typeof first[key], 'string');
  for (const value of Object.values(first)) {
    assert.ok(value.length > 0);
    assert.doesNotMatch(value, /undefined|NaN|\[object/);
  }
  assert.equal(JSON.stringify(view), before);
  assert.deepEqual(second, first);
});

test('a unique winner reports the numeric lead over second, including a tied second', () => {
  const clear = outcome(
    resultView('Ada', [
      row('Ada', 12, 11234, 1, 1),
      row('Bola', 18, 10984, 2, 2),
      row('Cat', 25, 10100, 3, 3),
    ]),
  );
  assert.equal(clear.heading, 'You beat the group.');
  assert.equal(clear.rank, '1st');
  assert.equal(clear.caption, 'You finished 2.50 points ahead of second.');
  assert.equal(clear.exit, 'Sold at 12s for 112.34 points.');
  assert.equal(clear.cardTitle, 'I BEAT THE GROUP.');

  const close = outcome(
    resultView('Ada', [
      row('Ada', 8, 11200, 1, 1),
      row('Bola', 14, 11000, 2, 2),
      row('Cat', 14, 11000, 3, 2),
      row('Dee', 20, 10000, 4, 4),
    ]),
  );
  assert.equal(close.rank, '1st');
  assert.equal(close.caption, 'You finished 2.00 points ahead of second.');
});

test('tied leaders have a 0.00 gap and no fictitious second place', () => {
  const rows = [
    row('Ada', 9, 11100, 1, 1),
    row('Bola', 11, 11100, 2, 1),
    row('Cat', 16, 10750, 3, 3),
  ];
  for (const name of ['Ada', 'Bola']) {
    const result = outcome(resultView(name, rows));
    assert.equal(result.heading, 'You tied at the top.');
    assert.equal(result.rank, 'Tied for 1st');
    assert.equal(result.caption, 'Same score. 0.00 points between you.');
    assert.doesNotMatch(result.caption, /second/);
    assert.equal(result.exit, `Sold at ${rows.find((entry) => entry.name === name).t}s for 111.00 points.`);
    assert.equal(result.cardTitle, 'WE TIED AT THE TOP.');
  }

  const threeWay = outcome(
    resultView('Cat', [
      row('Ada', 5, 11100, 1, 1),
      row('Bola', 6, 11100, 2, 1),
      row('Cat', 7, 11100, 3, 1),
      row('Dee', 9, 11000, 4, 4),
    ]),
  );
  assert.equal(threeWay.rank, 'Tied for 1st');
  assert.equal(threeWay.caption, 'Same score. 0.00 points between you.');
  assert.equal(threeWay.cardTitle, 'WE TIED AT THE TOP.');

  const fourth = outcome(
    resultView('Dee', [
      row('Ada', 5, 11100, 1, 1),
      row('Bola', 6, 11100, 2, 1),
      row('Cat', 7, 11100, 3, 1),
      row('Dee', 9, 11000, 4, 4),
    ]),
  );
  assert.equal(fourth.rank, '4th');
  assert.equal(fourth.caption, 'You finished 1.00 points behind the best.');
  assert.equal(fourth.heading, 'They caught a better exit.');
  assert.equal(fourth.cardTitle, 'THEY CAUGHT A BETTER EXIT.');
});

test('lower ties share truthful competition ordinals and report the gap behind the best', () => {
  const rows = [
    row('Ada', 5, 11000, 1, 1),
    row('Bola', 10, 10800, 2, 2),
    row('Cat', 12, 10800, 3, 2),
    row('Dee', 14, 10800, 4, 2),
    row('Eve', 20, 10000, 5, 5),
  ];
  for (const name of ['Bola', 'Cat', 'Dee']) {
    const result = outcome(resultView(name, rows));
    assert.equal(result.heading, 'They caught a better exit.');
    assert.equal(result.rank, 'Tied for 2nd');
    assert.equal(result.caption, 'You finished 2.00 points behind the best.');
    assert.equal(result.cardTitle, 'THEY CAUGHT A BETTER EXIT.');
  }

  const last = outcome(resultView('Eve', rows));
  assert.equal(last.rank, '5th');
  assert.equal(last.caption, 'You finished 10.00 points behind the best.');
  assert.equal(last.exit, 'Sold at 20s for 100.00 points.');

  // Two shared firsts push the next tie to third, not second.
  const nested = [
    row('Ada', 4, 11000, 1, 1),
    row('Bola', 5, 11000, 2, 1),
    row('Cat', 8, 10900, 3, 3),
    row('Dee', 9, 10900, 4, 3),
    row('Eve', 12, 10000, 5, 5),
  ];
  for (const name of ['Cat', 'Dee']) {
    const result = outcome(resultView(name, nested));
    assert.equal(result.rank, 'Tied for 3rd');
    assert.equal(result.caption, 'You finished 1.00 points behind the best.');
  }
});

test('a single player at the deadline has no win and no rank, and explains there was no rival', () => {
  const result = outcome(
    resultView(
      'Ada',
      [row('Ada', 30, 10125, 1, 1)],
      { auto: true, sold: 30, tick: 30 },
    ),
  );

  assert.equal(result.heading, 'No rival this round.');
  assert.equal(result.rank, 'No rank');
  assert.equal(result.caption, 'Nobody else played before the invite closed.');
  assert.equal(result.exit, 'Auto-closed at 30s for 101.25 points.');
  assert.equal(result.cardTitle, 'NO RIVAL THIS ROUND.');

  assert.doesNotMatch(result.rank, /\d/);
  assert.doesNotMatch(result.rank, /\b(?:1st|2nd|3rd|4th|5th)\b/i);
  assert.match(`${result.heading} ${result.caption}`, /no rival/i);
  for (const key of ['heading', 'rank', 'caption', 'cardTitle']) {
    assert.doesNotMatch(
      result[key],
      /\b(won|win|wins|winner|beat|beats|top|best|first|1st|ahead|leads?|behind)\b/i,
      `${key} must not claim a win or a place for a solo player`,
    );
  }
  assert.doesNotMatch(result.exit, /sold/i);
  assert.match(result.exit, /auto-closed at 30s/i);
});

test('exit distinguishes an auto close at 30s from an actual sale, with or without the auto flag', () => {
  // A caller that omits the explicit flag still cannot turn a 30s deadline close into a sale.
  const inferred = freeze({
    state: 'result',
    name: 'Ada',
    sold: 30,
    tick: 30,
    rows: [row('Ada', 30, 10234, 1, 1)],
  });
  assert.equal(outcome(inferred).exit, 'Auto-closed at 30s for 102.34 points.');

  const soldEarly = outcome(
    resultView(
      'Ada',
      [row('Ada', 14, 10420, 1, 1)],
      { auto: false, sold: 14 },
    ),
  );
  assert.equal(soldEarly.heading, 'No rival this round.');
  assert.equal(soldEarly.rank, 'No rank');
  assert.equal(soldEarly.exit, 'Sold at 14s for 104.20 points.');
  assert.doesNotMatch(soldEarly.exit, /auto|closed|deadline/i);
});

test('an auto close in a group still ranks normally and never says the player sold', () => {
  const winner = outcome(
    resultView(
      'Ada',
      [
        row('Ada', 30, 11300, 1, 1),
        row('Bola', 12, 11200, 2, 2),
      ],
      { auto: true, sold: 30, tick: 30 },
    ),
  );
  assert.equal(winner.heading, 'You beat the group.');
  assert.equal(winner.rank, '1st');
  assert.equal(winner.caption, 'You finished 1.00 points ahead of second.');
  assert.equal(winner.exit, 'Auto-closed at 30s for 113.00 points.');
  assert.doesNotMatch(winner.exit, /sold/i);

  const caught = outcome(
    resultView(
      'Ada',
      [
        row('Ada', 30, 11100, 1, 2),
        row('Bola', 20, 11200, 2, 1),
      ],
      { auto: true, sold: 30, tick: 30 },
    ),
  );
  assert.equal(caught.heading, 'They caught a better exit.');
  assert.equal(caught.rank, '2nd');
  assert.equal(caught.caption, 'You finished 1.00 points behind the best.');
  assert.equal(caught.exit, 'Auto-closed at 30s for 111.00 points.');
  assert.equal(caught.cardTitle, 'THEY CAUGHT A BETTER EXIT.');
});

test('cardTitle stays short and uppercase, and row order does not change the outcome', () => {
  const cases = [
    resultView('Ada', [row('Ada', 8, 11200, 1, 1), row('Bola', 10, 11000, 2, 2)]),
    resultView('Ada', [row('Ada', 8, 11200, 1, 1), row('Bola', 10, 11200, 2, 1)]),
    resultView('Ada', [row('Ada', 8, 11000, 1, 2), row('Bola', 10, 11200, 2, 1)]),
    resultView('Ada', [row('Ada', 30, 10100, 1, 1)], { auto: true, sold: 30, tick: 30 }),
  ];
  for (const view of cases) {
    const result = outcome(view);
    assert.equal(result.cardTitle, result.cardTitle.toUpperCase());
    assert.match(result.cardTitle, /[A-Z]/);
    assert.ok(result.cardTitle.length <= 26, `${result.cardTitle} is too long for the card`);
  }

  const rows = [
    row('Bola', 18, 10984, 2, 2),
    row('Cat', 25, 10100, 3, 3),
    row('Ada', 12, 11234, 1, 1),
  ];
  assert.deepEqual(outcome(resultView('Bola', rows)), outcome(resultView('Bola', [...rows].reverse())));
  assert.equal(outcome(resultView('Bola', rows)).caption, 'You finished 2.50 points behind the best.');
});
