import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seriesSummary } from '../src/series-poster.js';

const row = (name, total, points, rank) => ({
  name,
  total,
  points,
  ...(rank === undefined ? {} : { rank }),
});

const victoryWords = /\b(?:won|win|wins|winner|victory|victorious|champion)\b/i;

function summarize(view) {
  const before = structuredClone(view);
  const result = seriesSummary(view);
  assert.deepEqual(view, before);
  return result;
}

test('a lone entrant has no place or rank and no victory wording', () => {
  const solo = row('Ada', 7, [3, 2, 2], 1);
  const result = summarize({ name: 'Ada', series: [solo] });

  assert.equal(result.kind, 'solo');
  assert.equal(result.place, null);
  assert.equal(result.tied, false);
  assert.equal(result.total, 7);
  assert.equal(result.mine, solo);

  assert.match(result.rank, /\b(?:no\s+(?:rank|place)|unranked)\b/i);
  assert.doesNotMatch(result.rank, /\d|\b(?:1st|2nd|3rd|4th|5th)\b/i);

  const prose = `${result.heading} ${result.rank} ${result.caption}`;
  assert.doesNotMatch(prose, victoryWords);
  assert.doesNotMatch(prose, /\b(?:beat|beats|took|first|1st|top)\b/i);
  assert.match(
    `${result.heading} ${result.caption}`,
    /\b(?:one entrant|nobody else|no rival|no opponent|alone)\b/i,
  );
});

test('shared first is a tie at first and names the co-leader', () => {
  // Cy scores the most on the last leg, but Ada and Bo are tied for the series lead.
  const series = [
    row('Ada', 7, [3, 2, 2], 1),
    row('Bo', 7, [2, 3, 2], 1),
    row('Cy', 5, [1, 1, 3], 3),
  ];

  for (const [viewer, other] of [
    ['Ada', 'Bo'],
    ['Bo', 'Ada'],
  ]) {
    const mine = series.find((entry) => entry.name === viewer);
    const result = summarize({ name: viewer, series });

    assert.equal(result.kind, 'tie');
    assert.equal(result.place, 1);
    assert.equal(result.tied, true);
    assert.equal(result.total, 7);
    assert.equal(result.mine, mine);
    assert.match(result.rank, /\btied\b/i);
    assert.match(result.rank, /\b1st\b/i);
    assert.ok(result.caption.includes(other), 'the caption should identify the other co-leader');
    assert.match(`${result.heading} ${result.caption}`, /\b(?:tied|level|same|share|shared)\b/i);
    assert.doesNotMatch(
      `${result.heading} ${result.caption}`,
      /\b(?:sole|outright|uniquely|clear of second)\b/i,
    );
  }
});

test('a shared lower place keeps the competition place and gap behind the leader', () => {
  // The last leg is won by Cy, while Ada leads the series and three players tie below.
  const series = [
    row('Ada', 9, [4, 4, 1], 1),
    row('Bo', 7, [3, 2, 2], 2),
    row('Cy', 7, [2, 1, 4], 2),
    row('Dee', 7, [1, 3, 3], 2),
  ];

  for (const viewer of ['Bo', 'Cy', 'Dee']) {
    const mine = series.find((entry) => entry.name === viewer);
    const result = summarize({ name: viewer, series });

    assert.equal(result.kind, 'tie');
    assert.equal(result.place, 2);
    assert.equal(result.tied, true);
    assert.equal(result.total, 7);
    assert.equal(result.mine, mine);
    assert.match(result.rank, /\btied\b/i);
    assert.match(result.rank, /\b2nd\b/i);
    assert.match(result.caption, /\b2\s*points?\b/i);
    assert.match(result.caption, /\b(?:behind|back)\b/i);
    assert.match(result.caption, /\bleader\b/i);

    assert.equal(result.heading, 'Ada took the Gauntlet.');
    const personal = `${result.rank} ${result.caption}`;
    assert.doesNotMatch(personal, victoryWords);
    assert.doesNotMatch(personal, /\b(?:beat|beats|took|first|1st|top)\b/i);
  }
});

test('the series winner wins on total even after losing the last leg', () => {
  // Ada has the lowest last-leg score but the highest series total.
  const series = [
    row('Ada', 9, [4, 4, 1]),
    row('Bo', 7, [3, 2, 2]),
    row('Cy', 7, [2, 1, 4]),
    row('Dee', 7, [1, 3, 3]),
  ];
  const mine = series[0];
  const result = summarize({ name: 'Ada', series });

  assert.equal(result.kind, 'win');
  assert.equal(result.place, 1);
  assert.equal(result.tied, false);
  assert.equal(result.total, 9);
  assert.equal(result.mine, mine);
  assert.match(result.rank, /\b1st\b/i);
  assert.doesNotMatch(result.rank, /\btied\b/i);
  assert.match(
    `${result.heading} ${result.caption}`,
    /\b(?:won|win|winner|victory|took|beat|gauntlet)\b/i,
  );
  assert.match(result.caption, /\b2\s*points?\b/i);
  assert.match(result.caption, /\b(?:clear|ahead|lead|margin)\b/i);
});

test('a loss ranks by the series total, not a last-leg win, with no victory wording', () => {
  // Cy wins the last leg but is last in the series.
  const series = [
    row('Ada', 7, [3, 3, 1]),
    row('Bo', 6, [2, 2, 2]),
    row('Cy', 5, [1, 1, 3]),
  ];
  const mine = series[2];
  const result = summarize({ name: 'Cy', series });

  assert.equal(result.kind, 'loss');
  assert.equal(result.place, 3);
  assert.equal(result.tied, false);
  assert.equal(result.total, 5);
  assert.equal(result.mine, mine);
  assert.match(result.rank, /\b3rd\b/i);
  assert.doesNotMatch(result.rank, /\btied\b/i);
  assert.match(result.caption, /\b2\s*points?\b/i);
  assert.match(result.caption, /\b(?:behind|back)\b/i);
  assert.match(result.caption, /\bleader\b/i);

  const prose = `${result.heading} ${result.rank} ${result.caption}`;
  assert.doesNotMatch(prose, victoryWords);
  assert.doesNotMatch(
    prose,
    /\b(?:you|your)\b[^.]*\b(?:took|beat|ahead|first|1st|victory|winner)\b/i,
  );
});

test('Ada 5 Timi 4: the outright winner is named for both viewers, unsorted', () => {
  const series = [
    row('Timi', 4, [1, 2, 1], 2),
    row('Ada', 5, [2, 1, 2], 1),
  ];

  for (const [viewer, kind, place, rank, caption, total] of [
    ['Ada', 'win', 1, '1st', '1 point clear of second.', 5],
    ['Timi', 'loss', 2, '2nd', '1 point behind the leader.', 4],
  ]) {
    const mine = series.find((entry) => entry.name === viewer);
    const result = summarize({ name: viewer, series });

    assert.equal(result.heading, 'Ada took the Gauntlet.');
    assert.equal(result.kind, kind);
    assert.equal(result.place, place);
    assert.equal(result.tied, false);
    assert.equal(result.total, total);
    assert.equal(result.mine, mine);
    assert.equal(result.rank, rank);
    assert.equal(result.caption, caption);
  }
});

test('co-leaders seen by third have no sole-winner headline', () => {
  const series = [
    row('Bo', 7, [2, 3, 2], 1),
    row('Ada', 7, [3, 2, 2], 1),
    row('Cy', 5, [1, 1, 3], 3),
  ];
  const mine = series.find((entry) => entry.name === 'Cy');
  const result = summarize({ name: 'Cy', series });

  assert.equal(result.kind, 'loss');
  assert.equal(result.place, 3);
  assert.equal(result.tied, false);
  assert.equal(result.total, 5);
  assert.equal(result.mine, mine);
  assert.equal(result.rank, '3rd');
  assert.equal(result.caption, '2 points behind the leader.');
  assert.doesNotMatch(result.heading, /\b(?:Ada|Bo)\b/);
  assert.doesNotMatch(result.heading, /\btook the Gauntlet\b/i);
  assert.match(result.heading, /\b(?:tied|level|share|shared)\b/i);
});

test('max nickname keeps its case in the winner headline', () => {
  const series = [
    row('Timi', 4, [1, 1, 2]),
    row('max', 5, [2, 2, 1]),
  ];

  for (const viewer of ['max', 'Timi']) {
    const result = summarize({ name: viewer, series });
    assert.equal(result.heading, 'max took the Gauntlet.');
  }
});
