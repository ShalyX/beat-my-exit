import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as api from '../src/round.js';
import test from 'node:test';
const csv = readFileSync(new URL('../../noah-replay-2026-12-17.csv', import.meta.url), 'utf8');
const closes = csv
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => +line.split(',')[1]);
const expected = closes.map((p) => Math.round((p * 10000) / closes[0]));

test('story uses the chronological historical closes; rejects truncated, gapped or changed points', () => {
  assert.deepEqual(api.parseTape(csv), expected);
  for (const invalid of [
    '',
    csv.replace('13:29', '13:28'),
    csv.replace('124.80', '124.79'),
    csv.replace('124.80', 'NaN'),
    csv.trim().split('\n').slice(0, -1).join('\n'),
  ])
    assert.throws(() => api.parseTape(invalid));
});

test('a late timer cannot move a tap to an old price or reopen the sale', () => {
  const state = api.start(expected, 400);
  api.advance(state, 14450);
  assert.equal(state.tick, 14);
  assert.equal(api.sell(state, 16400), true);
  assert.equal(state.sold, 16);
  assert.equal(api.sell(state, 18000), false);
  assert.equal(state.sold, 16);
  assert.throws(() => api.grade(state));
  api.advance(state, 34000);
  assert.equal(state.sold, 16);
  assert.equal(api.grade(state).rank, 1);
});

test('no early reveal before a decision; the exact deadline closes automatically', () => {
  const state = api.start(expected, 500);
  api.advance(state, 545, true);
  assert.equal(state.closed, false);
  assert.equal(api.sell(state, 30500), false);
  assert.equal(state.auto, true);
  assert.equal(state.sold, 30);
  assert.equal(state.closed, true);
});

test('rank, tie and last-place rules agree with independent source prices for every possible exit', () => {
  const opponents = [6, 15, 21, 27].map((t) => expected[t]);
  for (const [t, q] of expected.entries()) {
    const state = api.start(expected, 0);
    api.sell(state, t * 1000);
    api.advance(state, 30000);
    const result = api.grade(state);
    assert.equal(result.rank, 1 + opponents.filter((price) => price > q).length);
    assert.equal(result.margin, q - expected[15]);
    assert.equal(result.unique, !opponents.includes(q));
    if (t === 15) assert.equal(api.rankLabel(result.rank, result.unique), 'Tied for 1st');
    if (t === 6) assert.equal(api.rankLabel(result.rank, result.unique), 'Tied for 4th');
    assert.equal(result.last, q > expected[6] ? 'Dami' : q < expected[6] ? 'You' : '');
    assert.equal(result.all.find((r) => r.name === 'You').t, t);
  }
});
