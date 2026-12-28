export const CATEGORIES = {
  adult: 'Adult nursing',
  mch: 'Maternal and child',
  fund: 'Fundamentals',
  pharm: 'Pharmacology',
  mgmt: 'Management',
  mhc: 'Mental health and community',
};

export const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

// Practice also offers calculations, which cut across the categories.
export const PRACTICE_CATEGORIES = { ...CATEGORIES, calc: 'Calculations' };

const inCategory = (q, cat) => (cat === 'calc' ? q.calc : q.cat === cat);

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
  return questions.filter((q) => (!categories.length || categories.some((cat) => inCategory(q, cat))) && (level === 'all' || q.level === level));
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

export const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// Whole days since 1970 for a 'YYYY-MM-DD' key, free of time zone and clock-change effects.
export const dayNumber = (key = dayKey()) => Date.parse(`${key}T00:00:00Z`) / 86400000;

const REVIEW_GAPS = [1, 3, 7];
export const LEARNED = REVIEW_GAPS.length;

// A wrong answer restarts the schedule; a correct one only counts once the question is due.
export function schedule(entry, correct, today) {
  if (!correct) return { box: 0, due: today + REVIEW_GAPS[0] };
  if (!entry || entry.box >= LEARNED || entry.due > today) return entry;
  const box = entry.box + 1;
  return { box, due: today + (REVIEW_GAPS[box] ?? 0) };
}

export function reviewGroups(questions, review, today) {
  const groups = { due: [], soon: [], later: [], learned: [] };
  for (const q of questions) {
    const entry = review[q.id];
    if (!entry) continue;
    const key = entry.box >= LEARNED ? 'learned' : entry.due <= today ? 'due' : entry.due <= today + 3 ? 'soon' : 'later';
    groups[key].push(q);
  }
  return groups;
}

// Days in a row with at least one answer, ending today or yesterday.
export function streak(days, today) {
  const active = new Set(Object.keys(days).map(dayNumber));
  let day = active.has(today) ? today : today - 1;
  let count = 0;
  while (active.has(day)) {
    count++;
    day--;
  }
  return count;
}

export function weakest(questions, history, minimum = 5) {
  return Object.keys(CATEGORIES)
    .map((cat) => {
      const done = questions.filter((q) => q.cat === cat && history[q.id] !== undefined);
      return { cat, done: done.length, score: percent(done.filter((q) => history[q.id] === q.answer).length, done.length) };
    })
    .filter((c) => c.done >= minimum && c.score < 100)
    .sort((a, b) => a.score - b.score)
    .slice(0, 2);
}

export function paceText(totalMs, count, answered, remainingMs) {
  const minutes = Math.trunc((answered * (totalMs / count) - (totalMs - remainingMs)) / 60000);
  if (!minutes) return 'On pace';
  return `${Math.abs(minutes)} ${Math.abs(minutes) === 1 ? 'minute' : 'minutes'} ${minutes > 0 ? 'ahead of' : 'behind'} pace`;
}

const READY_WEIGHTS = { adult: 40, mch: 30, fund: 20, mgmt: 10 };

// Accuracy on the latest answers, weighted like the exam; null until there is enough to go on.
export function readiness(questions, history, seen, { latest = 200, minimum = 50, perSection = 5 } = {}) {
  const recent = questions
    .filter((q) => history[q.id] !== undefined)
    .sort((a, b) => (seen[b.id] || 0) - (seen[a.id] || 0))
    .slice(0, latest);
  const sections = Object.keys(READY_WEIGHTS).map((section) => {
    const mine = recent.filter((q) => (SECTION_OF[q.cat] ?? q.cat) === section);
    return { section, done: mine.length, score: percent(mine.filter((q) => history[q.id] === q.answer).length, mine.length) };
  });
  const enough = recent.length >= minimum && sections.every((s) => s.done >= perSection);
  const score = enough ? Math.round(sections.reduce((sum, s) => sum + (s.score * READY_WEIGHTS[s.section]) / 100, 0)) : null;
  return { score, answered: recent.length, minimum, sections };
}

// The same question for everyone all day, a different one tomorrow.
export const dailyQuestion = (questions, day) => questions[(day * 7919) % questions.length];
