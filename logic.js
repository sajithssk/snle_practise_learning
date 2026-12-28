export const CATEGORIES = {
  adult: 'Adult nursing',
  mch: 'Maternal and child',
  fund: 'Fundamentals',
  pharm: 'Pharmacology',
  mgmt: 'Management',
  mhc: 'Mental health and community',
};

export const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

// Categories the official blueprint counts inside a larger section.
export const SECTION_OF = { mhc: 'adult', pharm: 'fund' };

// Questions per part, following the blueprint's 40/30/20/10 weights.
export const TESTS = {
  short: { name: 'Short test', parts: 1, minutes: 60, quota: { adult: 15, mhc: 5, mch: 15, fund: 6, pharm: 4, mgmt: 5 } },
  full: { name: 'Full exam', parts: 2, minutes: 120, breakMinutes: 30, quota: { adult: 30, mhc: 10, mch: 30, fund: 13, pharm: 7, mgmt: 10 } },
};

export const PASS_TARGET = 60;

export const sizeOf = (test) => test.parts * Object.values(test.quota).reduce((a, b) => a + b, 0);

export function shuffle(items, rnd = Math.random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Never-seen questions first, then the ones seen longest ago; random within ties.
export function pick(pool, count, seen, rnd = Math.random) {
  return shuffle(pool, rnd)
    .sort((a, b) => (seen[a.id] || 0) - (seen[b.id] || 0))
    .slice(0, count);
}

// An empty category list means all categories.
export function filterQuestions(questions, categories, level) {
  return questions.filter((q) => (!categories.length || categories.includes(q.cat)) && (level === 'all' || q.level === level));
}

export function canBuild(test, questions) {
  return Object.entries(test.quota).every(([cat, n]) => questions.filter((q) => q.cat === cat).length >= n * test.parts);
}

export function buildParts(test, questions, seen, rnd = Math.random) {
  const parts = Array.from({ length: test.parts }, () => []);
  for (const [cat, n] of Object.entries(test.quota)) {
    const chosen = pick(questions.filter((q) => q.cat === cat), n * test.parts, seen, rnd);
    parts.forEach((part, i) => part.push(...chosen.slice(i * n, (i + 1) * n).map((q) => q.id)));
  }
  return parts.map((part) => shuffle(part, rnd));
}

export function tally(ids, answers, byId) {
  const sections = {};
  let correct = 0;
  for (const id of ids) {
    const q = byId[id];
    const cat = SECTION_OF[q.cat] ?? q.cat;
    sections[cat] ??= { correct: 0, total: 0 };
    sections[cat].total++;
    if (answers[id] === q.answer) {
      sections[cat].correct++;
      correct++;
    }
  }
  return { correct, total: ids.length, sections };
}

export const mistakes = (questions, history) => questions.filter((q) => history[q.id] !== undefined && history[q.id] !== q.answer);

export const percent = (n, total) => (total ? Math.round((n / total) * 100) : 0);

export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
