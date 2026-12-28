import { QUESTIONS } from './questions.js';
import {
  CATEGORIES, PRACTICE_CATEGORIES, LEVELS, TESTS, PASS_TARGET, sizeOf, shuffle, pick, filterQuestions,
  canBuild, buildParts, tally, mistakes, percent, clock,
  LEARNED, dayKey, dayNumber, schedule, reviewGroups, streak, weakest, paceText, readiness, dailyQuestion, SECTION_OF,
} from './logic.js';
import { CHEAT_SHEET } from './cheatsheet.js';
import { WHY_NOT } from './whynot.js';
import { enterScreen, fillBars, answered as playAnswered, countUp, confetti } from './motion.js';
import { ask, closeDialogs } from './dialog.js';

const KEY = 'snle.v1';
const LETTERS = ['A', 'B', 'C', 'D'];
const SECTION_LABELS = { adult: 'Adult (with mental health and community)', fund: 'Fundamentals (with pharmacology)' };
const byId = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
const root = document.getElementById('app');

let saveFailed = false;
const state = load();
let view = { name: 'home' };
const setup = { categories: [], level: 'all', count: 10 };
let lastTick = 0;

function load() {
  const empty = {
    name: '', history: {}, seen: {}, tests: [], test: null, practice: null, review: null,
    notes: {}, saved: {}, days: {}, daily: null, plan: { examDate: '', goal: 20 }, theme: 'auto', textSize: 'normal',
  };
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    const saved = { ...empty, ...JSON.parse(raw) };
    // A redeploy may remove questions an unfinished test still points to.
    if (saved.test && !saved.test.parts.flat().every((id) => byId[id])) saved.test = null;
    if (saved.test?.phase === 'answer') saved.test.paused = true;
    if (saved.practice && !saved.practice.items.every((item) => byId[item.id])) saved.practice = null;
    if (saved.daily && !byId[saved.daily.id]) saved.daily = null;
    // Mistakes made before reviews existed are due straight away.
    saved.review ??= Object.fromEntries(mistakes(QUESTIONS, saved.history).map((q) => [q.id, { box: 0, due: dayNumber() }]));
    return saved;
  } catch {
    try {
      if (raw) localStorage.setItem(`${KEY}.bak`, raw);
    } catch {
      saveFailed = true;
    }
    return { ...empty, review: {} };
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    saveFailed = false;
  } catch {
    saveFailed = true;
  }
}

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props || {})) {
    if (name === 'onclick') el.addEventListener('click', value);
    else if (value !== false && value != null) el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c || c === 0));
  return el;
}

const button = (label, onclick, kind = '', extra = {}) => h('button', { type: 'button', class: `btn ${kind}`, onclick, ...extra }, label);
const chip = (label, on, onclick) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), onclick }, label);
const title = (text) => h('h1', {}, text);
const sub = (text, cls = '') => h('p', { class: `sub ${cls}` }, text);
const foot = (...children) => h('div', { class: 'end' }, ...children);
const bar = (value, from) => h('div', { class: 'bar' }, h('span', { style: `width:${value}%`, 'data-from': from == null ? null : `${from}%` }));
const credit = () => h('p', { class: 'credit' }, 'Made with ', h('span', { class: 'heart', role: 'img', 'aria-label': 'love' }, '♥'), ' by Sajith');
const ring = (score) => h('div', { class: 'ring', style: `--p:${score}`, 'data-score': score, role: 'img', 'aria-label': `${score} percent` }, h('b', {}, `${score}%`));
const dots = (step) => h('div', { class: 'dots', 'aria-label': `Step ${step + 1} of 3` }, [0, 1, 2].map((i) => h('span', { class: i === step ? 'on' : '' })));
const link = (label, onclick) => h('button', { type: 'button', class: 'link', onclick }, label);
const back = (label = 'Home', to = 'home') => h('div', { class: 'top' }, link(`‹ ${label}`, () => go(to)));
const info = (...lines) => h('ul', { class: 'info' }, lines.map((line) => h('li', {}, line)));
const meta = (q) => `${CATEGORIES[q.cat]} · ${LEVELS[q.level]}`;

const DEPTH = {
  home: 0, examStep: 0, goalStep: 0, plan: 2, setup: 2, review: 2, savedList: 2, cheats: 2, answered: 2, ready: 2,
  rename: 3, daily: 3, practice: 3, practiceDone: 3,
};
const depthOf = (v) => (v.name === 'test' && (v.grid || v.answers) ? 2 : (DEPTH[v.name] ?? 1));
// One depth per history step, so the phone's back button walks up one screen at a time.
let trail = history.state?.trail ?? [0];
let pending = null;

const record = (method) => history[method]({ view, trail: [...trail] }, '');

function show(next) {
  closeDialogs();
  if (answering() && next.name !== 'test') {
    state.test.paused = true;
    save();
  }
  view = next;
  render();
  window.scrollTo(0, 0);
  animate();
}

// Timed questions stay still so nothing distracts from the clock.
function animate() {
  if (view.name === 'test' && state.test?.phase === 'answer') return;
  enterScreen(root, ['home', 'practise', 'ready', 'answered', 'settings'].includes(view.name) && !!state.name);
  fillBars(root);
  const ring = root.querySelector('[data-score]');
  if (ring) countUp(ring);
  if (view.celebrate) {
    view.celebrate = false;
    if (Number(ring?.dataset.score) >= PASS_TARGET) confetti();
  }
}

function enter(next) {
  const depth = depthOf(next);
  const deeper = depth > trail.at(-1);
  if (deeper) trail.push(depth);
  show(next);
  record(deeper ? 'pushState' : 'replaceState');
}

function go(name, props = {}) {
  const next = { name, ...props };
  const depth = depthOf(next);
  let steps = 0;
  while (trail.length - steps > 1 && trail[trail.length - 1 - steps] > depth) steps++;
  if (steps) {
    trail = trail.slice(0, -steps);
    pending = next;
    return history.go(-steps);
  }
  enter(next);
}

window.addEventListener('popstate', (e) => {
  if (pending) {
    const next = pending;
    pending = null;
    return enter(next);
  }
  trail = e.state?.trail ?? [0];
  show(e.state?.view ?? { name: 'home' });
});

function applyLook() {
  const root = document.documentElement;
  const dark = state.theme === 'dark' || (state.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.size = state.textSize;
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0f1a1d' : '#f4f7f7';
}

function render() {
  applyLook();
  const screen = state.name ? SCREENS[view.name]() : welcomeScreen();
  updateTabs();
  root.replaceChildren(...(saveFailed ? [h('p', { class: 'note', role: 'alert' }, 'Your progress could not be saved on this device.')] : []), ...screen.flat(Infinity).filter(Boolean));
}

const TABS = [
  { label: 'Home', icon: '⌂', screens: ['home', 'settings', 'plan', 'ready', 'daily'], open: () => go('home') },
  { label: 'Practise', icon: '✎', screens: ['practise', 'setup', 'review', 'savedList', 'cheats'], open: () => go('practise') },
  { label: 'Test', icon: '◷', screens: ['testSetup', 'test'], open: () => openTest() },
  { label: 'Progress', icon: '▥', screens: ['progress', 'answered'], open: () => go('progress') },
];
// Created once so the marker can slide between tabs.
const tabBar = h('nav', { class: 'tabs', 'aria-label': 'Main' }, h('span', { class: 'ink', 'aria-hidden': 'true' }),
  TABS.map((tab) => h('button', { type: 'button', onclick: tab.open }, h('i', { 'aria-hidden': 'true' }, tab.icon), tab.label)));
document.body.append(tabBar);

// Hidden wherever leaving by accident would cost something: questions, a running test, first-visit steps.
function updateTabs() {
  const index = TABS.findIndex((tab) => tab.screens.includes(view.name));
  const hidden = !state.name || index < 0 || (view.name === 'test' && testRunning());
  tabBar.hidden = hidden;
  document.body.classList.toggle('with-tabs', !hidden);
  if (hidden) return;
  tabBar.firstElementChild.style.transform = `translateX(${index * 100}%)`;
  tabBar.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-current', i === index ? 'page' : 'false'));
}

function card(heading, text, onclick, disabled = false) {
  return h(onclick ? 'button' : 'div', { class: 'card', type: onclick ? 'button' : null, onclick, disabled }, h('b', {}, heading), h('span', { class: 'sub' }, text));
}

function welcomeScreen() {
  const input = h('input', { id: 'name', class: 'field', maxlength: '30', autocomplete: 'given-name', required: true });
  const form = h(
    'form',
    { class: 'middle' },
    !state.name && [dots(0), h('div', { class: 'hero', 'aria-hidden': 'true' }, '+')],
    h('h1', { class: 'center' }, state.name ? 'Change your name' : 'Welcome to SNLE Practice'),
    h('label', { for: 'name' }, 'What is your name?'),
    input,
    h('button', { type: 'submit', class: 'btn' }, 'Continue'),
    !state.name && credit(),
  );
  input.value = state.name;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return input.focus();
    const first = !state.name;
    state.name = name;
    save();
    go(first ? 'examStep' : 'home');
  });
  return [form];
}

function examStep() {
  const date = h('input', { type: 'date', class: 'field', id: 'exam', value: state.plan.examDate, min: dayKey() });
  date.addEventListener('change', () => {
    state.plan.examDate = date.value;
    save();
  });
  return [
    dots(1),
    title(`Hi, ${state.name}`),
    h('label', { for: 'exam' }, 'When is your exam?'),
    date,
    foot(button('Continue', () => go('goalStep')), link('Skip for now', () => go('goalStep'))),
  ];
}

function goalStep() {
  return [
    dots(2),
    title('Daily goal'),
    sub('How many questions a day?'),
    h('div', { class: 'chips' }, [10, 20, 40].map((n) => chip(String(n), state.plan.goal === n, () => ((state.plan.goal = n), save(), render())))),
    foot(button('Start studying', () => go('home'))),
  ];
}

const answeredCount = () => QUESTIONS.filter((q) => state.history[q.id] !== undefined).length;
const testRunning = () => state.test && state.test.phase !== 'done';
const daysToExam = () => (state.plan.examDate ? dayNumber(state.plan.examDate) - dayNumber() : null);

function studyCard() {
  const left = daysToExam();
  const today = state.days[dayKey()] ?? 0;
  const run = streak(state.days, dayNumber());
  const heading = left === null ? 'Set your exam date' : left > 0 ? `${left} ${left === 1 ? 'day' : 'days'} to your exam` : left === 0 ? 'Your exam is today' : 'Update your exam date';
  return h(
    'button',
    { type: 'button', class: 'card', onclick: () => go('plan') },
    h('b', {}, heading),
    h('span', { class: 'sub' }, `Today ${today} of ${state.plan.goal} questions · ${run ? '🔥 ' : ''}${run} day streak`),
    bar(Math.min(100, percent(today, state.plan.goal))),
  );
}

const readinessLabel = (score) => (score < PASS_TARGET ? 'Below the practice target' : score < 75 ? 'Getting there' : 'Looking strong');

function readinessCard() {
  const { score, answered, minimum } = readiness(QUESTIONS, state.history, state.seen);
  return h(
    'button',
    { type: 'button', class: 'card', onclick: () => go('ready') },
    h('b', {}, score === null ? 'Readiness' : `Readiness: ${score}%`),
    score !== null && h('div', { class: 'bar meter' }, h('span', { style: `width:${score}%` })),
    h('span', { class: 'sub' }, score !== null ? `${readinessLabel(score)}. Tap for details.` : answered < minimum ? `Answer ${minimum - answered} more questions to see it.` : 'Answer a few in every section to see it.'),
  );
}

const quickTen = () => startPractice(pick(QUESTIONS, 10, state.seen));

function home() {
  const doneToday = state.daily?.day === dayKey() && state.daily.choice !== null;
  return [
    h('div', { class: 'top' }, title(`Hi, ${state.name}`), h('button', { type: 'button', class: 'pill', onclick: () => go('settings') }, '⚙ Settings')),
    studyCard(),
    h(
      'div',
      { class: 'grid2' },
      h('button', { type: 'button', class: 'card quick', onclick: quickTen }, h('b', {}, '⚡ Quick 10'), h('span', { class: 'sub' }, 'Start now')),
      h('button', { type: 'button', class: 'card', onclick: () => go('daily') }, h('b', {}, "📅 Today's question"), h('span', { class: 'sub' }, doneToday ? 'Answered ✓' : 'Not answered yet')),
    ),
    readinessCard(),
    state.practice && h('button', { type: 'button', class: 'card current', onclick: () => go('practice') }, h('b', {}, 'Continue practice'), h('span', { class: 'sub' }, `Question ${state.practice.index + 1} of ${state.practice.items.length}`)),
    testRunning() && h('button', { type: 'button', class: 'card current', onclick: openTest }, h('b', {}, 'Continue timed test'), h('span', { class: 'sub' }, 'Your test is saved where you left it.')),
    foot(
      h('p', { class: 'note' }, 'Tip: add this page to your Home Screen and open it from there, so your progress is kept.'),
      sub('Not affiliated with SCFHS or Prometric. Questions are not reviewed by a nurse.', 'fine center'),
      credit(),
    ),
  ];
}

function practiseScreen() {
  const groups = reviewGroups(QUESTIONS, state.review, dayNumber());
  const saved = Object.keys(state.saved).filter((id) => byId[id]).length;
  return [
    title('Practise'),
    card('Choose categories', 'No time limit. See the answer after each question.', () => go('setup')),
    weakButton(),
    card('Review', groups.due.length ? `${groups.due.length} due today` : 'Nothing due today', () => go('review')),
    card('Saved', `${saved} ${saved === 1 ? 'question' : 'questions'}`, () => go('savedList')),
    card('Cheat sheet', testRunning() ? 'Closed during a test' : 'Values and antidotes', () => go('cheats'), testRunning()),
  ];
}

function dailyScreen() {
  const today = dayKey();
  if (state.daily?.day !== today) {
    state.daily = { day: today, id: dailyQuestion(QUESTIONS, dayNumber()).id, order: shuffle([0, 1, 2, 3]), choice: null };
    save();
  }
  const { id, order, choice } = state.daily;
  const q = byId[id];
  const answered = choice !== null;
  const answer = (picked) => {
    state.daily.choice = picked;
    recordAnswer(id, picked);
    state.seen[id] = Date.now();
    save();
    render();
    playAnswered(root);
  };
  return [
    back(),
    title("📅 Today's question"),
    sub(meta(q)),
    h('p', { class: 'q' }, q.q),
    options(q, order, answered ? choice : undefined, answered ? null : answer, view.explain),
    answered && h(
      'div',
      { class: 'card', 'aria-live': 'polite' },
      h('b', {}, choice === q.answer ? 'Correct 🎉' : 'Not quite'),
      h('span', { class: 'sub' }, q.why),
      choice !== q.answer && !view.explain && [h('b', {}, 'Why yours is wrong'), h('span', { class: 'sub' }, whyNot(q, choice))],
    ),
    answered && button(view.explain ? 'Hide other explanations' : 'Explain all options', () => ((view.explain = !view.explain), render()), 'ghost'),
    foot(answered ? [sub('Come back tomorrow for the next one.', 'center'), button('⚡ Quick 10', quickTen)] : sub('Tap an answer', 'center')),
  ];
}

function readyScreen() {
  const { score, answered, minimum, sections } = readiness(QUESTIONS, state.history, state.seen);
  const labels = { adult: 'Adult nursing (40% of exam)', mch: 'Maternal and child (30%)', fund: 'Fundamentals (20%)', mgmt: 'Management (10%)' };
  const lowest = [...sections].filter((s) => s.done).sort((a, b) => a.score - b.score)[0];
  const improve = () => {
    const pool = QUESTIONS.filter((q) => (SECTION_OF[q.cat] ?? q.cat) === lowest.section);
    startPractice(pick(pool, 20, state.seen));
  };
  return [
    back(),
    title('Readiness'),
    h(
      'div',
      { class: 'card center' },
      score === null
        ? [h('b', {}, 'Not enough answers yet'), h('span', { class: 'sub' }, `${answered} of ${minimum} answered, with at least 5 in every section.`)]
        : [
          h('div', { class: 'big', 'data-score': score }, h('span', {}, `${score}%`)),
          h('div', { class: 'bar meter' }, h('span', { style: `width:${score}%` })),
          h('span', { class: 'sub' }, `${readinessLabel(score)} · practice target ${PASS_TARGET}%`),
        ],
    ),
    h('div', { class: 'card' }, sections.map((s) => [
      h('div', { class: 'score' }, h('span', {}, labels[s.section]), h('b', {}, s.done ? `${s.score}%` : '–')),
      bar(s.score),
    ])),
    lowest && button(`Practise ${CATEGORIES[lowest.section]}`, improve),
    sub('An estimate from your last 200 answers, weighted like the exam. It is not an official score and cannot predict a pass.', 'fine'),
  ];
}

const FILTERS = {
  all: ['All', (q) => state.history[q.id] !== undefined],
  wrong: ['Wrong', (q) => state.history[q.id] !== undefined && state.history[q.id] !== q.answer],
  right: ['Right', (q) => state.history[q.id] === q.answer],
  saved: ['Saved', (q) => !!state.saved[q.id]],
};

function answeredScreen() {
  const filter = view.filter ?? 'all';
  const list = QUESTIONS.filter(FILTERS[filter][1]).sort((a, b) => (state.seen[b.id] || 0) - (state.seen[a.id] || 0));
  const limit = view.limit ?? 30;
  const status = (q) => (state.history[q.id] === undefined ? h('p', { class: 'sub' }, 'Not answered') : h('p', { class: `tag ${state.history[q.id] === q.answer ? 'ok' : 'bad'}` }, state.history[q.id] === q.answer ? '✓ Right' : '✕ Wrong'));
  return [
    back('Progress', 'progress'),
    title('My answered questions'),
    h('div', { class: 'chips' }, Object.entries(FILTERS).map(([key, [label]]) => chip(label, key === filter, () => {
      Object.assign(view, { filter: key, limit: 30 });
      render();
      enterScreen(root, true);
    }))),
    !list.length && sub('Nothing here yet.'),
    list.slice(0, limit).map((q) => noteCard(q, [status(q), saveStar(q.id)])),
    list.length > limit && button(`Show more (${list.length - limit} left)`, () => ((view.limit = limit + 30), render()), 'ghost'),
  ];
}

function setupScreen() {
  const matches = filterQuestions(QUESTIONS, setup.categories, setup.level);
  const set = (key, value) => () => {
    setup[key] = value;
    render();
  };
  const counts = [10, 20, 50].filter((n) => n < matches.length);
  const count = counts.includes(setup.count) ? setup.count : matches.length;
  const toggle = (cat) => () => {
    setup.categories = setup.categories.includes(cat) ? setup.categories.filter((c) => c !== cat) : [...setup.categories, cat];
    render();
  };
  return [
    back('Practise', 'practise'),
    title('Practice'),
    info('No time limit.', 'You see the answer and why after each question.', 'Wrong answers come back under Review.'),
    weakButton(),
    h('h2', {}, 'Categories'),
    sub('Choose one or more.'),
    h(
      'div',
      { class: 'chips' },
      chip('All', !setup.categories.length, set('categories', [])),
      Object.entries(PRACTICE_CATEGORIES).map(([cat, text]) => chip(text, setup.categories.includes(cat), toggle(cat))),
    ),
    h('h2', {}, 'Difficulty'),
    h('div', { class: 'chips' }, Object.entries({ all: 'All', ...LEVELS }).map(([value, text]) => chip(text, setup.level === value, set('level', value)))),
    h('h2', {}, 'How many questions'),
    h('div', { class: 'chips' }, counts.map((n) => chip(String(n), count === n, set('count', n))), chip(`All (${matches.length})`, count === matches.length, set('count', Infinity))),
    foot(
      sub(matches.length ? `${matches.length} questions match. They come in random order.` : 'No questions match. Choose another category or difficulty.', 'center'),
      button('Start practice', () => startPractice(pick(matches, count, state.seen)), '', { disabled: !matches.length }),
    ),
  ];
}

async function startPractice(questions) {
  const unfinished = state.practice?.items.some((item) => item.choice !== null);
  if (unfinished && !(await ask('Start a new round?', 'Your unfinished practice will be replaced.', 'Start new round'))) return;
  state.practice = { items: shuffle(questions).map((q) => ({ id: q.id, order: shuffle([0, 1, 2, 3]), choice: null })), index: 0 };
  save();
  go('practice');
}

function weakButton() {
  const weak = weakest(QUESTIONS, state.history);
  if (!weak.length) return null;
  const cats = weak.map((c) => c.cat);
  return h(
    'button',
    { type: 'button', class: 'card', onclick: () => startPractice(pick(filterQuestions(QUESTIONS, cats, 'all'), 20, state.seen)) },
    h('b', {}, 'Practise my weak areas'),
    h('span', { class: 'sub' }, cats.map((cat) => CATEGORIES[cat]).join(' and ')),
  );
}

// One place records an answer, for practice and timed tests alike.
function recordAnswer(id, choice) {
  state.history[id] = choice;
  const entry = schedule(state.review[id], choice === byId[id].answer, dayNumber());
  if (entry) state.review[id] = entry;
  state.days[dayKey()] = (state.days[dayKey()] ?? 0) + 1;
}

function saveStar(id) {
  const on = !!state.saved[id];
  return h('button', { type: 'button', class: 'pill', 'aria-pressed': String(on), onclick: () => {
    if (on) delete state.saved[id];
    else state.saved[id] = true;
    save();
    render();
  } }, on ? '★ Saved' : '☆ Save');
}

function noteField(id) {
  const area = h('textarea', { class: 'field', id: `note-${id}`, maxlength: '500', rows: '3', placeholder: 'What should you remember next time?' });
  area.value = state.notes[id] ?? '';
  area.addEventListener('input', () => {
    if (area.value.trim()) state.notes[id] = area.value;
    else delete state.notes[id];
    save();
  });
  return [h('label', { for: `note-${id}` }, 'My note'), area];
}

// Why a wrong option is wrong; WHY_NOT follows the order of options[1..3].
const whyNot = (q, option) => WHY_NOT[q.id]?.[option - 1];

function options(q, order, choice, onpick, explain = false) {
  const revealed = !onpick && choice !== undefined;
  return order.map((original, i) => {
    const isAnswer = revealed && original === q.answer;
    const isWrong = revealed && original === choice && !isAnswer;
    const tag = isAnswer ? '✓ Correct answer' : isWrong ? '✕ Your answer' : '';
    return h(
      'button',
      {
        type: 'button',
        class: `opt ${isAnswer ? 'ok' : isWrong ? 'bad' : ''}`,
        'aria-pressed': String(original === choice),
        disabled: !onpick,
        onclick: onpick && (() => onpick(original)),
      },
      h('i', {}, LETTERS[i]),
      h('span', {}, q.options[original], tag && h('span', { class: `tag ${isAnswer ? 'ok' : 'bad'}` }, tag), explain && original !== q.answer && h('span', { class: 'sub' }, whyNot(q, original))),
    );
  });
}

function practiceScreen() {
  if (!state.practice) return leave('home');
  const { items, index } = state.practice;
  const item = items[index];
  const q = byId[item.id];
  const answered = item.choice !== null;
  const last = index === items.length - 1;
  const answer = (choice) => {
    item.choice = choice;
    recordAnswer(q.id, choice);
    state.seen[q.id] = Date.now();
    save();
    render();
    playAnswered(root);
  };
  const next = () => {
    if (last) return finishPractice();
    state.practice.index += 1;
    save();
    go('practice');
  };
  return [
    h('div', { class: 'top' }, link('‹ Back', () => history.back()), h('span', {}, `Question ${index + 1} of ${items.length}`), saveStar(q.id)),
    bar(percent(index + 1, items.length), percent(index, items.length)),
    sub(meta(q)),
    h('p', { class: 'q' }, q.q),
    options(q, item.order, answered ? item.choice : undefined, answered ? null : answer, view.explain),
    answered && h(
      'div',
      { class: 'card', 'aria-live': 'polite' },
      h('b', {}, 'Why this is correct'),
      h('span', { class: 'sub' }, q.why),
      item.choice !== q.answer && !view.explain && [h('b', {}, 'Why yours is wrong'), h('span', { class: 'sub' }, whyNot(q, item.choice))],
    ),
    answered && button(view.explain ? 'Hide other explanations' : 'Explain all options', () => ((view.explain = !view.explain), render()), 'ghost'),
    answered && (item.choice !== q.answer || state.notes[q.id]) && noteField(q.id),
    answered ? foot(button(last ? 'See my score' : 'Next question', next)) : foot(sub('Tap an answer', 'center')),
  ];
}

// A screen whose data is gone (finished, reset or changed in another tab) falls back to another one.
function leave(name) {
  view = { name };
  record('replaceState');
  return SCREENS[name]();
}

function finishPractice() {
  const { items } = state.practice;
  const correct = items.filter((i) => i.choice === byId[i.id].answer).length;
  state.tests.push({ date: Date.now(), size: 'practice', score: percent(correct, items.length) });
  state.practice = null;
  save();
  go('practiceDone', { correct, total: items.length, celebrate: true });
}

function practiceDone() {
  const { correct, total } = view;
  const wrong = total - correct;
  return [
    back(),
    h('h1', { class: 'center' }, percent(correct, total) >= PASS_TARGET ? 'Great work!' : 'Practice done'),
    ring(percent(correct, total)),
    sub(`${correct} of ${total} correct`, 'center'),
    (state.days[dayKey()] ?? 0) >= state.plan.goal && card(`🔥 ${streak(state.days, dayNumber())} day streak`, "You met today's goal."),
    wrong > 0 && card(`${wrong} to review`, 'They come back under Review tomorrow.'),
    foot(wrong > 0 && button('See Review', () => go('review')), button('Practice again', () => go('setup'), 'ghost')),
  ];
}

function noteCard(q, extra) {
  const editing = view.editing === q.id;
  const note = state.notes[q.id];
  const shown = view.shown === q.id;
  return h(
    'div',
    { class: 'card' },
    h('span', { class: 'sub' }, meta(q)),
    h('p', { class: 'q' }, q.q),
    shown && [h('p', { class: 'tag ok' }, `✓ Correct: ${q.options[q.answer]}`), h('p', { class: 'sub' }, q.why)],
    h('button', { type: 'button', class: 'pill', onclick: () => ((view.shown = shown ? null : q.id), render()) }, shown ? 'Hide answer' : 'Show answer'),
    editing ? noteField(q.id) : note && h('p', { class: 'note' }, h('b', {}, 'My note'), note),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'pill', onclick: () => ((view.editing = editing ? null : q.id), render()) }, editing ? 'Done' : note ? 'Edit note' : '+ Add note'), extra),
  );
}

function reviewListScreen() {
  const groups = reviewGroups(QUESTIONS, state.review, dayNumber());
  const open = [...groups.due, ...groups.soon, ...groups.later];
  const rows = [['Due today', groups.due.length], ['Due in the next 3 days', groups.soon.length], ['Due later', groups.later.length], ['Learned', groups.learned.length]];
  return [
    back('Practise', 'practise'),
    title('Review'),
    sub(`Missed questions come back after 1, 3 and 7 days. ${LEARNED} correct reviews and they are done.`),
    h('div', { class: 'card' }, rows.map(([label, n]) => h('div', { class: 'kv' }, h('span', {}, label), h('b', {}, String(n))))),
    open.map((q) => noteCard(q)),
    foot(
      groups.due.length ? button(`Review ${groups.due.length} due`, () => startPractice(groups.due)) : null,
      open.length > groups.due.length ? button(`Practise all ${open.length} now`, () => startPractice(open), 'ghost') : null,
      !open.length && button('Start practice', () => go('setup')),
    ),
  ];
}

function savedScreen() {
  const list = QUESTIONS.filter((q) => state.saved[q.id]);
  return [
    back('Practise', 'practise'),
    title('Saved'),
    !list.length && sub('Tap Save on any question to keep it here.'),
    list.map((q) => noteCard(q, saveStar(q.id))),
    foot(list.length ? button(`Practise these ${list.length}`, () => startPractice(list)) : button('Start practice', () => go('setup'))),
  ];
}

function cheatsScreen() {
  if (testRunning()) return leave('home');
  const tab = view.tab ?? Object.keys(CHEAT_SHEET)[0];
  return [
    back('Practise', 'practise'),
    title('Cheat sheet'),
    h('div', { class: 'chips' }, Object.keys(CHEAT_SHEET).map((name) => chip(name, name === tab, () => ((view.tab = name), render())))),
    CHEAT_SHEET[tab].map(([heading, rows]) => h('div', { class: 'card' }, h('b', {}, heading), rows.map(([k, v]) => h('div', { class: 'kv' }, h('span', {}, k), h('b', {}, v))))),
    sub('Typical values. Your laboratory or hospital may differ slightly.', 'fine'),
  ];
}

function planScreen() {
  const today = dayNumber();
  const date = h('input', { type: 'date', class: 'field', id: 'exam', value: state.plan.examDate, min: dayKey() });
  date.addEventListener('change', () => {
    state.plan.examDate = date.value;
    save();
  });
  // Redrawing on change would replace the field while the date is still being entered.
  date.addEventListener('blur', () => setTimeout(render));
  const left = daysToExam();
  const unseen = QUESTIONS.length - answeredCount();
  const monday = today - ((new Date().getDay() + 6) % 7);
  return [
    back(),
    title('Study plan'),
    h('label', { for: 'exam' }, 'Exam date'),
    date,
    h('h2', {}, 'Questions per day'),
    h('div', { class: 'chips' }, [10, 20, 40].map((n) => chip(String(n), state.plan.goal === n, () => ((state.plan.goal = n), save(), render())))),
    left > 0 && unseen > 0 && h('p', { class: 'note' }, `To see the remaining ${unseen} once before your exam, do about ${Math.ceil(unseen / left)} a day.`),
    h(
      'div',
      { class: 'card' },
      h('b', {}, `${streak(state.days, today)} day streak`),
      h('div', { class: 'dots' }, ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter, i) => {
        const done = Object.keys(state.days).some((key) => dayNumber(key) === monday + i);
        return h('span', { class: done ? 'on' : '', 'aria-label': `${letter}${done ? ', practised' : ''}` }, letter);
      })),
    ),
  ];
}

async function resetApp() {
  const lost = [
    'Your name, exam date and daily goal',
    'Progress, scores and streak',
    'Saved questions and notes',
    'Unfinished practice and tests',
    'Appearance and text size',
  ];
  const message = `This permanently deletes:\n${lost.map((item) => `• ${item}`).join('\n')}\nThis cannot be undone.`;
  if (!(await ask('Reset the whole app?', message, 'Delete everything', 'danger'))) return;
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(`${KEY}.bak`);
  } catch {
    saveFailed = true;
    return render();
  }
  Object.assign(state, load());
  Object.assign(setup, { categories: [], level: 'all', count: 10 });
  go('home');
}

// True when opened from the Home Screen icon, where there is nothing left to install.
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// No browser on iPhone lets a website install itself, so this explains the steps.
function showInstallSteps() {
  const steps = [
    "Open your browser's Share button or menu",
    'Choose "Add to Home Screen"',
    'Confirm, then open the app from the new icon',
  ];
  const message = `${steps.map((step, i) => `${i + 1}. ${step}`).join('\n')}\n\nBest done before you start studying. Your progress may not move to the new icon.`;
  ask('Add to your Home Screen', message, 'Got it', '', null);
}

function settingsScreen() {
  const choose = (label, key, options) => [
    h('h2', {}, label),
    h('div', { class: 'chips' }, Object.entries(options).map(([value, text]) => chip(text, state[key] === value, () => ((state[key] = value), save(), render())))),
  ];
  return [
    back(),
    title('Settings'),
    choose('Appearance', 'theme', { auto: 'Follow phone', light: 'Light', dark: 'Dark' }),
    choose('Text size', 'textSize', { normal: 'Normal', large: 'Large', xlarge: 'Extra large' }),
    h('h2', {}, 'More'),
    !installed() && button('Install app', showInstallSteps, 'ghost'),
    button('Study plan', () => go('plan'), 'ghost'),
    button('Change name', () => go('rename'), 'ghost'),
    h('h2', { class: 'danger-title' }, 'Start over'),
    button('Reset app', resetApp, 'danger'),
    sub('Removes everything saved on this phone, as if you opened the app for the first time.'),
    foot(sub('Works without internet after the first visit.', 'fine center'), credit()),
  ];
}

function progressScreen() {
  const done = QUESTIONS.filter((q) => state.history[q.id] !== undefined);
  const right = done.filter((q) => state.history[q.id] === q.answer).length;
  return [
    back(),
    title('My progress'),
    card('My answered questions', 'Look back by right, wrong or saved.', () => go('answered')),
    weakButton(),
    h(
      'div',
      { class: 'card' },
      h('b', {}, `${done.length} of ${QUESTIONS.length} answered`),
      h('span', { class: 'sub' }, done.length ? `${percent(right, done.length)}% correct · practice target ${PASS_TARGET}%` : 'Answer a question to see your score'),
      Object.entries(PRACTICE_CATEGORIES).map(([cat, label]) => {
        const all = filterQuestions(QUESTIONS, [cat], 'all').length;
        const mine = filterQuestions(done, [cat], 'all');
        const n = mine.length;
        const ok = mine.filter((q) => state.history[q.id] === q.answer).length;
        return [h('div', { class: 'score' }, h('span', {}, label), h('b', {}, `${n} of ${all}${n ? ` · ${percent(ok, n)}% correct` : ''}`)), bar(percent(n, all))];
      }),
    ),
    h(
      'div',
      { class: 'card' },
      h('b', {}, 'Past scores'),
      state.tests.length
        ? state.tests.slice(-10).reverse().map((t) => h('span', { class: 'sub' }, `${new Date(t.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${TESTS[t.size]?.name ?? 'Practice'} · ${t.score}%`))
        : h('span', { class: 'sub' }, 'Finish a practice round or a test to see it here'),
    ),
    foot(
      button('Reset my progress', async () => {
        if (!(await ask('Reset your progress?', 'This deletes all your progress, scores, notes and saved questions. It cannot be undone.', 'Delete everything'))) return;
        Object.assign(state, { history: {}, seen: {}, tests: [], test: null, practice: null, review: {}, notes: {}, saved: {}, days: {}, daily: null });
        save();
        render();
      }, 'ghost'),
    ),
  ];
}

function openTest() {
  go(state.test ? 'test' : 'testSetup', { size: 'short' });
}

function testSetup() {
  const choices = Object.entries(TESTS).map(([size, test]) => {
    const ready = canBuild(test, QUESTIONS);
    const length = test.parts > 1
      ? `${test.parts} parts of ${sizeOf(test) / test.parts} questions · ${test.minutes} minutes each · ${test.breakMinutes} minute break`
      : `${sizeOf(test)} questions · ${test.minutes} minutes`;
    return h(
      'button',
      { type: 'button', class: 'card', 'aria-pressed': String(view.size === size), disabled: !ready, onclick: () => ((view.size = size), render()) },
      h('b', {}, test.name),
      h('span', { class: 'sub' }, ready ? length : `${length}. Available when there are enough questions.`),
    );
  });
  return [
    back(),
    title('Timed test'),
    choices,
    h('h2', {}, 'Before you start'),
    info('About 72 seconds per question.', 'Questions are random, in the exam\'s category mix.', 'Answers show only after a part ends.', 'No answer counts as wrong, so guess.', 'You can pause, flag and go back.', 'The cheat sheet is closed during a test.'),
    foot(button(`Start ${TESTS[view.size].name.toLowerCase()}`, () => startTest(view.size), '', { disabled: !canBuild(TESTS[view.size], QUESTIONS) })),
  ];
}

function startTest(size) {
  const parts = buildParts(TESTS[size], QUESTIONS, state.seen);
  state.test = {
    size, parts, part: 0, index: 0, phase: 'answer', paused: false,
    orders: Object.fromEntries(parts.flat().map((id) => [id, shuffle([0, 1, 2, 3])])),
    answers: {}, flags: {}, remainingMs: TESTS[size].minutes * 60000, breakEndsAt: 0,
  };
  lastTick = Date.now();
  save();
  go('test');
}

function update(change) {
  change(state.test);
  save();
  render();
  window.scrollTo(0, 0);
}

function testScreen() {
  const t = state.test;
  if (!t) {
    view = { name: 'testSetup', size: 'short' };
    record('replaceState');
    return testSetup();
  }
  if (t.phase === 'review') return reviewScreen();
  if (t.phase === 'break') return breakScreen();
  if (t.phase === 'done') return resultsScreen();
  if (t.paused) return pausedScreen();
  return view.grid ? gridScreen() : questionScreen();
}

const timeBar = (right) => h('div', { class: 'top' }, h('span', { class: 'time', id: 'clock', role: 'timer' }, clock(state.test.remainingMs)), right);
const pauseButton = () => h('button', { type: 'button', class: 'pill', onclick: () => update((t) => (t.paused = true)) }, '❚❚ Pause');

function pace() {
  const t = state.test;
  const ids = t.parts[t.part];
  return paceText(TESTS[t.size].minutes * 60000, ids.length, ids.filter((id) => t.answers[id] !== undefined).length, t.remainingMs);
}

function questionScreen() {
  const t = state.test;
  const ids = t.parts[t.part];
  const id = ids[t.index];
  const q = byId[id];
  const last = t.index === ids.length - 1;
  const move = (step) => () => update((test) => (test.index += step));
  const grid = () => go('test', { grid: true });
  return [
    timeBar(pauseButton()),
    h('p', { class: 'pace', id: 'pace' }, pace()),
    bar(percent(t.index + 1, ids.length)),
    h(
      'div',
      { class: 'top' },
      h('span', {}, `${t.parts.length > 1 ? `Part ${t.part + 1} · ` : ''}Question ${t.index + 1} of ${ids.length}`),
      h('span', { class: 'row' }, saveStar(id), h('button', { type: 'button', class: 'pill', 'aria-pressed': String(!!t.flags[id]), onclick: () => update((test) => (test.flags[id] = !test.flags[id])) }, t.flags[id] ? '⚑ Flagged' : '⚑ Flag')),
    ),
    h('p', { class: 'q' }, q.q),
    options(q, t.orders[id], t.answers[id], (choice) => {
      t.answers[id] = choice;
      save();
      render();
    }),
    foot(
      h('div', { class: 'row' }, button('Back', move(-1), 'ghost', { disabled: t.index === 0 }), button(last ? 'Review and finish' : 'Next', last ? grid : move(1))),
      button('All questions', grid, 'ghost'),
    ),
  ];
}

function gridScreen() {
  const t = state.test;
  const ids = t.parts[t.part];
  const answered = ids.filter((id) => t.answers[id] !== undefined).length;
  const left = ids.length - answered;
  const lastPart = t.part === t.parts.length - 1;
  const label = lastPart ? 'Finish test' : `Finish part ${t.part + 1}`;
  return [
    timeBar(h('span', {}, pauseButton(), ' ', h('button', { type: 'button', class: 'link', onclick: () => go('test') }, '‹ Back to question'))),
    sub(`${answered} answered · ${ids.filter((id) => t.flags[id]).length} flagged · ${left} left`),
    h(
      'div',
      { class: 'nums' },
      ids.map((id, i) =>
        h(
          'button',
          {
            type: 'button',
            class: t.flags[id] ? 'flag' : t.answers[id] !== undefined ? 'done' : '',
            'aria-label': `Question ${i + 1}${t.answers[id] !== undefined ? ', answered' : ''}${t.flags[id] ? ', flagged' : ''}`,
            onclick: () => {
              t.index = i;
              save();
              go('test');
            },
          },
          t.flags[id] ? `${i + 1} ⚑` : String(i + 1),
        ),
      ),
    ),
    foot(
      left > 0 && h('p', { class: 'note' }, `${left} questions have no answer. They count as wrong.`),
      button(label, async () => {
        const part = t.part;
        if (!(await ask(`${label}?`, 'You cannot change these answers afterwards.', label))) return;
        // Time may have run out while the popup was open.
        if (state.test === t && t.phase === 'answer' && t.part === part) submitPart();
      }),
    ),
  ];
}

function submitPart() {
  const t = state.test;
  const now = Date.now();
  for (const id of t.parts[t.part]) {
    state.seen[id] = now;
    if (t.answers[id] !== undefined) recordAnswer(id, t.answers[id]);
  }
  if (t.part === t.parts.length - 1) {
    const { correct, total } = tally(t.parts.flat(), t.answers, byId);
    t.phase = 'done';
    state.tests.push({ date: now, size: t.size, score: percent(correct, total) });
  } else {
    t.phase = 'review';
    t.breakEndsAt = now + TESTS[t.size].breakMinutes * 60000;
  }
  save();
  go('test', { celebrate: t.phase === 'done' });
}

function quitButton() {
  return button('Quit test', async () => {
    if (!(await ask('Quit this test?', 'Your answers in it will be lost.', 'Quit test'))) return;
    state.test = null;
    save();
    go('home');
  }, 'ghost');
}

function pausedScreen() {
  return [
    h(
      'div',
      { class: 'middle' },
      h('h1', { class: 'center' }, 'Test paused'),
      h('p', { class: 'big' }, clock(state.test.remainingMs)),
      sub('The clock is stopped and the question is hidden. You can close the app and come back later.', 'center'),
      button('Resume test', () => {
        lastTick = Date.now();
        update((t) => (t.paused = false));
      }),
      button('Home', () => go('home'), 'ghost'),
      quitButton(),
    ),
  ];
}

function answerList(ids) {
  const t = state.test;
  const wrong = ids.filter((id) => t.answers[id] !== byId[id].answer);
  const showAll = view.filter === 'all' || !wrong.length;
  const filter = (value) => () => ((view.filter = value), render());
  return [
    h('div', { class: 'chips' }, wrong.length > 0 && chip(`Wrong (${wrong.length})`, !showAll, filter('wrong')), chip(`All (${ids.length})`, showAll, filter('all'))),
    (showAll ? ids : wrong).map((id) => {
      const q = byId[id];
      const choice = t.answers[id];
      return h(
        'div',
        { class: 'card' },
        h('span', { class: 'sub' }, `Question ${ids.indexOf(id) + 1} · ${CATEGORIES[q.cat]}`),
        h('p', { class: 'q' }, q.q),
        choice !== q.answer && h('p', { class: 'tag bad' }, choice === undefined ? '✕ Not answered' : `✕ You: ${q.options[choice]}`),
        h('p', { class: 'tag ok' }, `✓ Correct: ${q.options[q.answer]}`),
        h('p', { class: 'sub' }, q.why),
      );
    }),
  ];
}

function reviewScreen() {
  const t = state.test;
  const ids = t.parts[t.part];
  const { correct, total } = tally(ids, t.answers, byId);
  return [
    title(`Part ${t.part + 1} answers`),
    h('p', { class: 'sub' }, `${correct} of ${total} correct · Break ends in `, h('span', { id: 'break' }, clock(t.breakEndsAt - Date.now()))),
    answerList(ids),
    foot(button('Go to break', () => update((test) => (test.phase = 'break'))), quitButton()),
  ];
}

function breakScreen() {
  const t = state.test;
  return [
    h(
      'div',
      { class: 'middle' },
      h('h1', { class: 'center' }, 'Break'),
      h('p', { class: 'big', id: 'break' }, clock(t.breakEndsAt - Date.now())),
      sub(`Part ${t.part + 2} starts only when you tap the button.`, 'center'),
      button(`Start part ${t.part + 2}`, () => {
        lastTick = Date.now();
        update((test) => Object.assign(test, { part: test.part + 1, index: 0, phase: 'answer', paused: false, remainingMs: TESTS[test.size].minutes * 60000 }));
      }),
      button(`See part ${t.part + 1} answers`, () => update((test) => (test.phase = 'review')), 'ghost'),
      button('Home', () => go('home'), 'ghost'),
      quitButton(),
    ),
  ];
}

function resultsScreen() {
  const t = state.test;
  const ids = t.parts.flat();
  const { correct, total, sections } = tally(ids, t.answers, byId);
  const score = percent(correct, total);
  if (view.answers) return [h('div', { class: 'top' }, link('‹ Results', () => history.back())), title('Answers'), answerList(ids)];
  return [
    back(),
    ring(score),
    sub(`${correct} of ${total} correct · ${score >= PASS_TARGET ? 'At or above' : 'Below'} our ${PASS_TARGET}% practice target`, 'center'),
    sub('This is not the official score.', 'center'),
    h(
      'div',
      { class: 'card' },
      Object.entries(sections).map(([cat, s]) => [
        h('div', { class: 'score' }, h('span', {}, SECTION_LABELS[cat] ?? CATEGORIES[cat]), h('b', {}, `${percent(s.correct, s.total)}%`)),
        bar(percent(s.correct, s.total)),
      ]),
    ),
    foot(button('See answers', () => go('test', { answers: true })), button('New test', () => go('testSetup', { size: t.size }), 'ghost')),
  ];
}

const SCREENS = {
  home, practise: practiseScreen, daily: dailyScreen, ready: readyScreen, answered: answeredScreen, setup: setupScreen, practice: practiceScreen, practiceDone, review: reviewListScreen,
  savedList: savedScreen, cheats: cheatsScreen, plan: planScreen, settings: settingsScreen,
  progress: progressScreen, testSetup, test: testScreen, rename: welcomeScreen, examStep, goalStep,
};

const answering = () => view.name === 'test' && state.test?.phase === 'answer' && !state.test.paused;

setInterval(() => {
  const now = Date.now();
  const elapsed = now - lastTick;
  lastTick = now;
  const breakEl = document.getElementById('break');
  if (breakEl && state.test) breakEl.textContent = clock(state.test.breakEndsAt - now);
  if (!answering()) return;
  const t = state.test;
  const before = Math.ceil(t.remainingMs / 1000);
  t.remainingMs = Math.max(0, t.remainingMs - elapsed);
  if (t.remainingMs === 0) return submitPart();
  if (Math.ceil(t.remainingMs / 1000) === before) return;
  save();
  const el = document.getElementById('clock');
  if (el) el.textContent = clock(t.remainingMs);
  const paceEl = document.getElementById('pace');
  if (paceEl) paceEl.textContent = pace();
}, 250);

window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  Object.assign(state, load());
  render();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && answering()) update((t) => (t.paused = true));
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline use unavailable', e));

view = history.state?.view ?? view;
record('replaceState');
render();
animate();
