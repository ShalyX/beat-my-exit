import assert from 'node:assert/strict';
import test from 'node:test';
import { standings } from '../server/series.mjs';

const row = (seat, name, q, t, rank) => ({ seat, name, q, t, rank });

test('scores each leg by N+1-rank and sums points in leg order for two players', () => {
  const legs = [
    [row(1, 'Ada', 990, 4, 1), row(2, 'Bo', 980, 9, 2)],
    [row(2, 'Bo', 990, 5, 1), row(1, 'Ada', 970, 11, 2)],
    [row(1, 'Ada', 995, 2, 1), row(2, 'Bo', 960, 14, 2)],
  ];

  assert.deepEqual(standings(legs), [
    { name: 'Ada', seat: 1, total: 5, rank: 1, points: [2, 1, 2] },
    { name: 'Bo', seat: 2, total: 4, rank: 2, points: [1, 2, 1] },
  ]);
});

test('awards equal points to tied ranks within a leg for three players', () => {
  const legs = [
    [row(1, 'Ada', 990, 3, 1), row(2, 'Bo', 990, 3, 1), row(3, 'Cy', 950, 8, 3)],
    [row(3, 'Cy', 995, 2, 1), row(1, 'Ada', 980, 6, 2), row(2, 'Bo', 940, 12, 3)],
    [row(1, 'Ada', 997, 1, 1), row(3, 'Cy', 970, 7, 2), row(2, 'Bo', 930, 15, 3)],
  ];

  assert.deepEqual(standings(legs), [
    { name: 'Ada', seat: 1, total: 8, rank: 1, points: [3, 2, 3] },
    { name: 'Cy', seat: 3, total: 6, rank: 2, points: [1, 3, 2] },
    { name: 'Bo', seat: 2, total: 5, rank: 3, points: [3, 1, 1] },
  ]);
});

test('handles four players with totals sorted independently of seat order', () => {
  const legs = [
    [row(4, 'Dee', 999, 1, 1), row(3, 'Cy', 990, 3, 2), row(2, 'Bo', 980, 6, 3), row(1, 'Ada', 970, 9, 4)],
    [row(1, 'Ada', 998, 2, 1), row(2, 'Bo', 985, 5, 2), row(3, 'Cy', 975, 8, 3), row(4, 'Dee', 960, 12, 4)],
    [row(2, 'Bo', 996, 1, 1), row(4, 'Dee', 988, 4, 2), row(1, 'Ada', 976, 7, 3), row(3, 'Cy', 950, 13, 4)],
  ];

  assert.deepEqual(standings(legs), [
    { name: 'Bo', seat: 2, total: 9, rank: 1, points: [2, 3, 4] },
    { name: 'Dee', seat: 4, total: 8, rank: 2, points: [4, 1, 3] },
    { name: 'Ada', seat: 1, total: 7, rank: 3, points: [1, 4, 2] },
    { name: 'Cy', seat: 3, total: 6, rank: 4, points: [3, 2, 1] },
  ]);
});

test('gives equal totals competition ranks 1,1,3 and breaks the tie by seat for five players', () => {
  const legs = [
    [
      row(1, 'Zed', 999, 1, 1),
      row(2, 'Amy', 990, 3, 2),
      row(3, 'Cora', 980, 6, 3),
      row(4, 'Dan', 970, 9, 4),
      row(5, 'Eve', 960, 12, 5),
    ],
    [
      row(1, 'Zed', 998, 2, 1),
      row(2, 'Amy', 985, 5, 2),
      row(3, 'Cora', 975, 8, 3),
      row(4, 'Dan', 965, 11, 4),
      row(5, 'Eve', 955, 14, 5),
    ],
    [
      row(2, 'Amy', 997, 1, 1),
      row(3, 'Cora', 988, 4, 2),
      row(1, 'Zed', 978, 7, 3),
      row(4, 'Dan', 968, 10, 4),
      row(5, 'Eve', 958, 13, 5),
    ],
  ];

  assert.deepEqual(standings(legs), [
    { name: 'Zed', seat: 1, total: 13, rank: 1, points: [5, 5, 3] },
    { name: 'Amy', seat: 2, total: 13, rank: 1, points: [4, 4, 5] },
    { name: 'Cora', seat: 3, total: 10, rank: 3, points: [3, 3, 4] },
    { name: 'Dan', seat: 4, total: 6, rank: 4, points: [2, 2, 2] },
    { name: 'Eve', seat: 5, total: 3, rank: 5, points: [1, 1, 1] },
  ]);
});

test('allows a comeback from last place on the first leg to first overall', () => {
  const legs = [
    [row(1, 'Ada', 990, 3, 1), row(2, 'Bo', 980, 6, 2), row(3, 'Cy', 950, 12, 3)],
    [row(3, 'Cy', 995, 2, 1), row(1, 'Ada', 975, 7, 2), row(2, 'Bo', 940, 15, 3)],
    [row(3, 'Cy', 997, 1, 1), row(2, 'Bo', 970, 8, 2), row(1, 'Ada', 930, 16, 3)],
  ];

  const result = standings(legs);
  assert.deepEqual(result, [
    { name: 'Cy', seat: 3, total: 7, rank: 1, points: [1, 3, 3] },
    { name: 'Ada', seat: 1, total: 6, rank: 2, points: [3, 2, 1] },
    { name: 'Bo', seat: 2, total: 5, rank: 3, points: [2, 1, 2] },
  ]);
  assert.equal(result[0].points[0], 1);
});

test('scores a single player across all three legs', () => {
  const legs = [
    [row(1, 'Solo', 990, 3, 1)],
    [row(1, 'Solo', 980, 8, 1)],
    [row(1, 'Solo', 970, 13, 1)],
  ];

  assert.deepEqual(standings(legs), [
    { name: 'Solo', seat: 1, total: 3, rank: 1, points: [1, 1, 1] },
  ]);
});

test('does not mutate the supplied legs or rows', () => {
  const legs = [
    [row(2, 'Bo', 990, 4, 1), row(1, 'Ada', 980, 9, 2)],
    [row(1, 'Ada', 990, 5, 1), row(2, 'Bo', 970, 11, 2)],
    [row(2, 'Bo', 995, 2, 1), row(1, 'Ada', 960, 14, 2)],
  ];
  const before = structuredClone(legs);
  for (const leg of legs) {
    for (const entry of leg) Object.freeze(entry);
    Object.freeze(leg);
  }
  Object.freeze(legs);

  const result = standings(legs);

  assert.deepEqual(legs, before);
  assert.deepEqual(result, [
    { name: 'Bo', seat: 2, total: 5, rank: 1, points: [2, 1, 2] },
    { name: 'Ada', seat: 1, total: 4, rank: 2, points: [1, 2, 1] },
  ]);
  assert.ok(Array.isArray(result[0].points));
  assert.notEqual(result[0].points, result[1].points);
});
