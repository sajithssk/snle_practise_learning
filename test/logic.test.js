import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, LEVELS, TESTS, sizeOf, pick, buildParts, canBuild, filterQuestions, tally, mistakes, clock, LEARNED, dayNumber, schedule, reviewGroups, streak, weakest, paceText, readiness, dailyQuestion } from '../logic.js';
import { QUESTIONS } from '../questions.js';
import { WHY_NOT } from '../whynot.js';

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

test('calculations are a practice category but not a timed test one', () => {
  const calc = filterQuestions(QUESTIONS, ['calc'], 'all');
  assert.equal(calc.length, 55);
  assert.ok(calc.every((q) => CATEGORIES[q.cat] && /^Formula: .+\nCalculation: /.test(q.why)));
  for (const t of Object.values(TESTS)) assert.ok(!('calc' in t.quota));
});

test('every wrong option of every question has its own explanation', () => {
  assert.deepEqual(Object.keys(WHY_NOT).sort(), QUESTIONS.map((q) => q.id).sort());
  for (const [id, notes] of Object.entries(WHY_NOT)) {
    assert.equal(notes.length, 3, id);
    assert.ok(notes.every((note) => note.length > 15 && !/\boption [A-D]\b/i.test(note)), id);
  }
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

test('a missed question returns after 1, 3 and 7 days and is then learned', () => {
  let entry = schedule(undefined, false, 100);
  assert.deepEqual(entry, { box: 0, due: 101 });
  assert.equal(schedule(entry, true, 100), entry, 'early correct answers do not count');
  entry = schedule(entry, true, 101);
  assert.deepEqual(entry, { box: 1, due: 104 });
  entry = schedule(entry, true, 104);
  assert.deepEqual(entry, { box: 2, due: 111 });
  entry = schedule(entry, true, 111);
  assert.equal(entry.box, LEARNED);
  assert.deepEqual(schedule(entry, false, 120), { box: 0, due: 121 });
  assert.equal(schedule(undefined, true, 100), undefined);
});

test('review groups', () => {
  const groups = reviewGroups(QUESTIONS, { ad01: { box: 0, due: 10 }, ad02: { box: 1, due: 12 }, ad03: { box: 2, due: 20 }, ad04: { box: LEARNED, due: 1 } }, 10);
  assert.deepEqual(Object.values(groups).map((g) => g.map((q) => q.id)), [['ad01'], ['ad02'], ['ad03'], ['ad04']]);
});

test('streak counts days in a row, ending today or yesterday', () => {
  const days = { '2026-12-26': 1, '2026-12-27': 4, '2026-12-28': 2 };
  assert.equal(streak(days, dayNumber('2026-12-28')), 3);
  assert.equal(streak(days, dayNumber('2026-12-29')), 3);
  assert.equal(streak(days, dayNumber('2026-12-30')), 0);
});

test('weak areas are the lowest scoring categories with enough answers', () => {
  const answers = (cat, right, wrong) => Object.fromEntries(bank.filter((q) => q.cat === cat).slice(0, right + wrong).map((q, i) => [q.id, i < right ? 0 : 1]));
  const history = { ...answers('adult', 4, 1), ...answers('mch', 1, 4), ...answers('fund', 5, 0), ...answers('pharm', 0, 2) };
  assert.deepEqual(weakest(bank, history).map((c) => c.cat), ['mch', 'adult']);
});

test('pace against an even split of the time', () => {
  const hour = 3_600_000;
  assert.equal(paceText(hour, 50, 10, hour - 600_000), '2 minutes ahead of pace');
  assert.equal(paceText(hour, 50, 5, hour - 420_000), '1 minute behind pace');
  assert.equal(paceText(hour, 50, 0, hour), 'On pace');
});

test('readiness needs enough answers in every section, then weights them like the exam', () => {
  const pickFrom = (cat, n) => bank.filter((q) => q.cat === cat).slice(0, n);
  const history = {};
  for (const q of pickFrom('adult', 20)) history[q.id] = 0;
  for (const q of pickFrom('mch', 20)) history[q.id] = 1;
  for (const q of pickFrom('fund', 10)) history[q.id] = 0;
  assert.equal(readiness(bank, history, {}).score, null, 'no management answers yet');
  for (const q of pickFrom('mgmt', 10)) history[q.id] = 0;
  assert.equal(readiness(bank, history, {}).score, 70);
});

test("today's question is stable within a day and changes the next", () => {
  assert.equal(dailyQuestion(QUESTIONS, 20815), dailyQuestion(QUESTIONS, 20815));
  assert.notEqual(dailyQuestion(QUESTIONS, 20815), dailyQuestion(QUESTIONS, 20816));
});
