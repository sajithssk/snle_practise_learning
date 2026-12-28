import { QUESTIONS } from './questions.js';
import {
  CATEGORIES, LEVELS, TESTS, PASS_TARGET, sizeOf, shuffle, pick, filterQuestions,
  canBuild, buildParts, tally, mistakes, percent, clock,
} from './logic.js';

const KEY = 'snle.v1';
const LETTERS = ['A', 'B', 'C', 'D'];
const SECTION_LABELS = { adult: 'Adult (with mental health and community)', fund: 'Fundamentals (with pharmacology)' };
const byId = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
const root = document.getElementById('app');

let saveFailed = false;
const state = load();
let view = { name: 'home' };
const setup = { categories: [], level: 'all', count: 10 };
let practice = null;
let lastTick = 0;

function load() {
  const empty = { name: '', history: {}, seen: {}, tests: [], test: null };
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    const saved = { ...empty, ...JSON.parse(raw) };
    // A redeploy may remove questions an unfinished test still points to.
    if (saved.test && !saved.test.parts.flat().every((id) => byId[id])) saved.test = null;
    if (saved.test?.phase === 'answer') saved.test.paused = true;
    return saved;
  } catch {
    try {
      if (raw) localStorage.setItem(`${KEY}.bak`, raw);
    } catch {
      saveFailed = true;
    }
    return empty;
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
const bar = (value) => h('div', { class: 'bar' }, h('span', { style: `width:${value}%` }));
const back = (label = 'Home', to = 'home') => h('div', { class: 'top' }, h('button', { type: 'button', class: 'link', onclick: () => go(to) }, `‹ ${label}`));
const meta = (q) => `${CATEGORIES[q.cat]} · ${LEVELS[q.level]}`;

function go(name, props = {}) {
  view = { name, ...props };
  render();
  window.scrollTo(0, 0);
}

function render() {
  const screen = state.name ? SCREENS[view.name]() : welcomeScreen();
  root.replaceChildren(...(saveFailed ? [h('p', { class: 'note', role: 'alert' }, 'Your progress could not be saved on this device.')] : []), ...screen.flat(Infinity).filter(Boolean));
}

function card(heading, text, onclick, disabled = false) {
  return h(onclick ? 'button' : 'div', { class: 'card', type: onclick ? 'button' : null, onclick, disabled }, h('b', {}, heading), h('span', { class: 'sub' }, text));
}

function welcomeScreen() {
  const input = h('input', { id: 'name', class: 'field', maxlength: '30', autocomplete: 'given-name', required: true });
  const form = h(
    'form',
    { class: 'middle' },
    h('h1', { class: 'center' }, 'Welcome to SNLE Practice'),
    h('label', { for: 'name' }, 'What is your name?'),
    input,
    h('button', { type: 'submit', class: 'btn' }, 'Continue'),
  );
  input.value = view.draft ?? '';
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return input.focus();
    state.name = name;
    save();
    go('home');
  });
  return [form];
}

function changeName() {
  view.draft = state.name;
  state.name = '';
  render();
}

function home() {
  const done = QUESTIONS.filter((q) => state.history[q.id] !== undefined).length;
  const wrong = mistakes(QUESTIONS, state.history).length;
  const running = state.test && state.test.phase !== 'done';
  return [
    h('div', {}, title(`Hi, ${state.name}`), sub('SNLE Practice · Saudi Nursing Licensure Exam'), h('button', { type: 'button', class: 'link', onclick: changeName }, 'Change name')),
    card('Practice', 'No time limit. See the answer after each question.', () => go('setup')),
    card(running ? 'Continue timed test' : 'Timed test', running ? 'Your test is saved where you left it.' : state.test ? 'See your last results or start a new test.' : 'Works like the real exam.', openTest),
    card('My mistakes', wrong ? `${wrong} to try again` : 'Nothing to try again yet', () => go('mistakes')),
    card('My progress', `${done} of ${QUESTIONS.length} questions answered`, () => go('progress')),
    foot(
      h('p', { class: 'note' }, 'Tip: add this page to your Home Screen and open it from there, so your progress is kept.'),
      sub('Not affiliated with SCFHS or Prometric. Questions are not reviewed by a nurse.', 'fine center'),
    ),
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
    back(),
    title('Practice'),
    h('h2', {}, 'Categories'),
    sub('Choose one or more.'),
    h(
      'div',
      { class: 'chips' },
      chip('All', !setup.categories.length, set('categories', [])),
      Object.entries(CATEGORIES).map(([cat, text]) => chip(text, setup.categories.includes(cat), toggle(cat))),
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

function startPractice(questions) {
  practice = { items: shuffle(questions).map((q) => ({ q, order: shuffle([0, 1, 2, 3]), choice: null })), index: 0 };
  go('practice');
}

function options(q, order, choice, onpick) {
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
      h('span', {}, q.options[original], tag && h('span', { class: `tag ${isAnswer ? 'ok' : 'bad'}` }, tag)),
    );
  });
}

function practiceScreen() {
  const { items, index } = practice;
  const item = items[index];
  const answered = item.choice !== null;
  const last = index === items.length - 1;
  const answer = (choice) => {
    item.choice = choice;
    state.history[item.q.id] = choice;
    state.seen[item.q.id] = Date.now();
    save();
    render();
  };
  return [
    h('div', { class: 'top' }, h('button', { type: 'button', class: 'link', onclick: () => go('home') }, '‹ End'), h('span', {}, `Question ${index + 1} of ${items.length}`)),
    bar(percent(index + 1, items.length)),
    sub(meta(item.q)),
    h('p', { class: 'q' }, item.q.q),
    options(item.q, item.order, answered ? item.choice : undefined, answered ? null : answer),
    answered && h('div', { class: 'card', 'aria-live': 'polite' }, h('b', {}, 'Why'), h('span', { class: 'sub' }, item.q.why)),
    answered
      ? foot(button(last ? 'See my score' : 'Next question', () => (last ? finishPractice() : ((practice.index += 1), go('practice')))))
      : foot(sub('Tap an answer', 'center')),
  ];
}

function finishPractice() {
  const { items } = practice;
  const correct = items.filter((i) => i.choice === i.q.answer).length;
  state.tests.push({ date: Date.now(), size: 'practice', score: percent(correct, items.length) });
  save();
  go('practiceDone');
}

function practiceDone() {
  const { items } = practice;
  const correct = items.filter((i) => i.choice === i.q.answer).length;
  const wrong = items.length - correct;
  return [
    back(),
    h('h1', { class: 'center' }, 'Practice done'),
    h('p', { class: 'big' }, `${percent(correct, items.length)}%`),
    sub(`${correct} of ${items.length} correct`, 'center'),
    wrong && card(`${wrong} to review`, 'They are saved in My mistakes.'),
    foot(wrong && button('Review my mistakes', () => go('mistakes')), button('Practice again', () => go('setup'), 'ghost')),
  ];
}

function mistakesScreen() {
  const list = mistakes(QUESTIONS, state.history);
  return [
    back(),
    title('My mistakes'),
    sub(list.length ? 'A question leaves this list once you answer it correctly.' : 'Nothing here. Questions you get wrong will show up for another try.'),
    list.map((q) => h('div', { class: 'card' }, h('span', { class: 'sub' }, meta(q)), h('p', { class: 'q' }, q.q))),
    foot(list.length ? button(`Practice these ${list.length}`, () => startPractice(list)) : button('Start practice', () => go('setup'))),
  ];
}

function progressScreen() {
  const done = QUESTIONS.filter((q) => state.history[q.id] !== undefined);
  const right = done.filter((q) => state.history[q.id] === q.answer).length;
  return [
    back(),
    title('My progress'),
    h(
      'div',
      { class: 'card' },
      h('b', {}, `${done.length} of ${QUESTIONS.length} answered`),
      h('span', { class: 'sub' }, done.length ? `${percent(right, done.length)}% correct · practice target ${PASS_TARGET}%` : 'Answer a question to see your score'),
      Object.entries(CATEGORIES).map(([cat, label]) => {
        const all = QUESTIONS.filter((q) => q.cat === cat).length;
        const n = done.filter((q) => q.cat === cat).length;
        const ok = done.filter((q) => q.cat === cat && state.history[q.id] === q.answer).length;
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
      button('Reset my progress', () => {
        if (!window.confirm('Delete all your progress and past scores?')) return;
        Object.assign(state, { history: {}, seen: {}, tests: [], test: null });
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
    card('How it works', "Random questions, in the exam's category mix. You can pause. Answers appear after each part."),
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
    bar(percent(t.index + 1, ids.length)),
    h(
      'div',
      { class: 'top' },
      h('span', {}, `${t.parts.length > 1 ? `Part ${t.part + 1} · ` : ''}Question ${t.index + 1} of ${ids.length}`),
      h('button', { type: 'button', class: 'pill', 'aria-pressed': String(!!t.flags[id]), onclick: () => update((test) => (test.flags[id] = !test.flags[id])) }, t.flags[id] ? '⚑ Flagged' : '⚑ Flag'),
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
      button(label, () => window.confirm(`${label}? You cannot change these answers afterwards.`) && submitPart()),
    ),
  ];
}

function submitPart() {
  const t = state.test;
  const now = Date.now();
  for (const id of t.parts[t.part]) {
    state.seen[id] = now;
    if (t.answers[id] !== undefined) state.history[id] = t.answers[id];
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
  go('test');
}

function quitButton() {
  return button('Quit test', () => {
    if (!window.confirm('Quit this test? Your answers in it will be lost.')) return;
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
  if (view.answers) return [back('Results', 'test'), title('Answers'), answerList(ids)];
  return [
    back(),
    h('p', { class: 'big' }, `${score}%`),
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
  home, setup: setupScreen, practice: practiceScreen, practiceDone, mistakes: mistakesScreen,
  progress: progressScreen, testSetup, test: testScreen,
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
}, 250);

window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  Object.assign(state, load());
  render();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && answering()) update((t) => (t.paused = true));
});

render();
