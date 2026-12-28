import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, LEVELS, TESTS, sizeOf, pick, buildParts, canBuild, filterQuestions, tally, mistakes, clock } from '../logic.js';
import { QUESTIONS } from '../questions.js';

const byId = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
const bank = Object.keys(CATEGORIES).flatMap((cat) => Array.from({ length: 100 }, (_, i) => ({ id: `${cat}${i}`, cat, level: 'easy', answer: 0 })));
const bankById = Object.fromEntries(bank.map((q) => [q.id, q]));

test('question bank is well formed', () => {
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length);
  assert.equal(new Set(QUESTIONS.map((q) => q.q)).size, QUESTIONS.length);
  for (const q of QUESTIONS) {
    assert.ok(CATEGORIES[q.cat] && LEVELS[q.level], q.id);
    assert.equal(new Set(q.options).size, 4, q.id);
    assert.ok(q.why.length > 20, q.id);
  }
});

test('test sizes and blueprint weights', () => {
  assert.equal(sizeOf(TESTS.short), 50);
  assert.equal(sizeOf(TESTS.full), 200);
  for (const t of Object.values(TESTS)) {
    const { adult, mhc, mch, fund, pharm, mgmt } = t.quota;
    const part = sizeOf(t) / t.parts;
    assert.deepEqual([adult + mhc, mch, fund + pharm, mgmt].map((n) => n / part), [0.4, 0.3, 0.2, 0.1]);
  }
});

test('the bank can build both tests', () => {
  assert.ok(canBuild(TESTS.short, QUESTIONS));
  assert.ok(canBuild(TESTS.full, QUESTIONS));
});

test('no explanation points at an option letter', () => {
  for (const q of QUESTIONS) assert.doesNotMatch(q.why, /\boption [A-D]\b|all of the above|none of the above/i, q.id);
});

test('parts follow the quota with no repeats', () => {
  const parts = buildParts(TESTS.full, bank, {});
  assert.equal(new Set(parts.flat()).size, 200);
  for (const ids of parts) {
    for (const [cat, n] of Object.entries(TESTS.full.quota)) assert.equal(ids.filter((id) => bankById[id].cat === cat).length, n);
  }
});

test('several categories can be combined, none means all', () => {
  assert.deepEqual([...new Set(filterQuestions(QUESTIONS, ['pharm', 'mgmt'], 'all').map((q) => q.cat))].sort(), ['mgmt', 'pharm']);
  assert.equal(filterQuestions(QUESTIONS, [], 'all').length, QUESTIONS.length);
});

test('unseen questions are picked before seen ones, oldest first', () => {
  const pool = [{ id: 'new' }, { id: 'old' }, { id: 'recent' }];
  assert.deepEqual(pick(pool, 3, { old: 1, recent: 2 }).map((q) => q.id), ['new', 'old', 'recent']);
});

test('scores roll up into blueprint sections and unanswered is wrong', () => {
  const ids = ['ad01', 'mh01', 'fu01', 'ph01'];
  const { correct, total, sections } = tally(ids, { ad01: 0, mh01: 1, ph01: 0 }, byId);
  assert.deepEqual([correct, total], [2, 4]);
  assert.deepEqual(sections, { adult: { correct: 1, total: 2 }, fund: { correct: 1, total: 2 } });
});

test('mistakes are latest wrong answers only', () => {
  assert.deepEqual(mistakes(QUESTIONS, { ad01: 2, ad02: 0 }).map((q) => q.id), ['ad01']);
});

test('clock format', () => {
  assert.equal(clock(7_200_000), '120:00');
  assert.equal(clock(59_001), '01:00');
  assert.equal(clock(-5), '00:00');
});
