// The Insights tests, unchanged in substance, now against the page module.
const path = require('path');
const { createInsights } = require(path.resolve(__dirname, 'insights-store.js'));

let disk = {};
const io = {
  load: () => (disk['insights.json'] === undefined ? null : JSON.parse(JSON.stringify(disk['insights.json']))),
  save: (d) => { disk['insights.json'] = JSON.parse(JSON.stringify(d)); },
  log: () => {},
};

let insights = null;

(async () => {
  const restart = async (t) => { insights = createInsights(io); await insights.start(t); };

  let pass = 0, fail = 0;
  const ok = (name, cond, extra) => {
    if (cond) { pass++; console.log('  PASS ' + name); }
    else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
  };
  const section = (t) => console.log('\n' + t);

  const D = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  // a stand-in for the task store, shaped the way tasks.all() returns it
  const fakeTasks = (tasks = [], log = {}) => ({ all: () => ({ tasks, series: [], log }) });

  // ---------------------------------------------------------------- focus
  section('logging focus');
  disk = {};
  await restart(fakeTasks());
  ok('a finished session is counted', insights.logFocus(25) === true);
  insights.logFocus(25);
  let s = insights.summary();
  ok('the minutes add up', s.minutes === 50, s.minutes);
  ok('the sessions are counted', s.sessions === 2, s.sessions);
  ok('it lands on today', s.days[s.days.length - 1].minutes === 50);
  ok('zero is refused', insights.logFocus(0) === false);
  ok('a negative is refused', insights.logFocus(-5) === false);
  ok('a day and a half is refused', insights.logFocus(2000) === false);
  ok('nonsense is refused', insights.logFocus('25') === false || insights.logFocus(NaN) === false);
  ok('and none of that changed the total', insights.summary().minutes === 50);

  section('focus survives a restart');
  await restart(fakeTasks());
  ok('the minutes are still there', insights.summary().minutes === 50, insights.summary().minutes);

  // ---------------------------------------------------------------- finished tasks
  section('counting finished tasks');
  disk = {};
  await restart(fakeTasks([
    { id: 'a', text: 'x', day: D(0), done: true, carried: 0 },
    { id: 'b', text: 'x', day: D(0), done: true, carried: 0 },
    { id: 'c', text: 'x', day: D(0), done: false, carried: 2 },
    { id: 'd', text: 'x', day: D(-2), done: true, carried: 0 },
    { id: 'e', text: 'x', day: D(-20), done: true, carried: 0 }, // outside the window
    { id: 'f', text: 'x', day: null, done: false, carried: 0 },  // in the Inbox
  ], { ['ser@' + D(0)]: { done: true }, ['ser@' + D(-2)]: { done: true } }));
  s = insights.summary();
  ok('today counts its own, series included', s.days[6].done === 3, s.days[6].done);
  ok('two days ago counts too', s.days[4].done === 2, s.days[4].done);
  ok('the week total is right', s.done === 5, s.done);
  ok('a task outside the week is left out', !s.days.some((d) => d.done > 3));
  ok('open tasks are counted', s.open === 1, s.open);
  ok('an Inbox task is not "open" on a day', s.open === 1);
  ok('carried tasks are counted', s.carried === 1, s.carried);
  ok('the best day is today', s.best.day === D(0), s.best);

  // ---------------------------------------------------------------- the window
  section('the seven-day window');
  ok('seven days come back', s.days.length === 7);
  ok('oldest first', s.days[0].day === D(-6) && s.days[6].day === D(0));
  ok('today is marked', s.days[6].today === true && s.days[0].today === false);
  ok('a longer window works too', insights.summary(30).days.length === 30);

  // ---------------------------------------------------------------- streaks
  section('streaks');
  disk = {};
  await restart(fakeTasks([
    { id: '1', text: 'x', day: D(0), done: true, carried: 0 },
    { id: '2', text: 'x', day: D(-1), done: true, carried: 0 },
    { id: '3', text: 'x', day: D(-2), done: true, carried: 0 },
    { id: '4', text: 'x', day: D(-4), done: true, carried: 0 }, // the day before is empty
  ]));
  ok('three days in a row', insights.summary().streak === 3, insights.summary().streak);

  disk = {};
  await restart(fakeTasks([
    { id: '1', text: 'x', day: D(-1), done: true, carried: 0 },
    { id: '2', text: 'x', day: D(-2), done: true, carried: 0 },
  ]));
  ok('an empty today does not break it', insights.summary().streak === 2, insights.summary().streak);

  disk = {};
  await restart(fakeTasks([{ id: '1', text: 'x', day: D(-3), done: true, carried: 0 }]));
  ok('a gap does break it', insights.summary().streak === 0, insights.summary().streak);

  disk = {};
  await restart(fakeTasks());
  ok('nothing finished is no streak', insights.summary().streak === 0);
  ok('and an empty week is all zeroes', insights.summary().done === 0 && insights.summary().minutes === 0);

  // ---------------------------------------------------------------- a file someone edited
  section('an insights.json someone edited by hand');
  disk = { 'insights.json': { version: 1, focus: {
    [D(0)]: { minutes: 30, sessions: 1 },
    'not-a-day': { minutes: 99, sessions: 9 },
    [D(-1)]: { minutes: -5, sessions: 1 },
    [D(-2)]: { minutes: 99999, sessions: 1 },
    [D(-3)]: { minutes: 0, sessions: 0 },
  } } };
  await restart(fakeTasks());
  s = insights.summary();
  ok('the good day survives', s.days[6].minutes === 30, s.days[6].minutes);
  ok('a bad day key is dropped', !Object.keys(insights.all().focus).includes('not-a-day'));
  ok('a negative is floored to zero and dropped', s.days[5].minutes === 0, s.days[5].minutes);
  ok('an impossible day is capped', s.days[4].minutes === 24 * 60, s.days[4].minutes);
  ok('an empty day is dropped', s.days[3].minutes === 0);


  // ---------------------------------------------------------------- focus aimed at a task
  section('focus aimed at a task');
  disk = {};
  await restart(fakeTasks());
  insights.logFocus(25, { id: 't1', text: 'مراجعة GES' });
  insights.logFocus(25, { id: 't1', text: 'مراجعة GES' });
  insights.logFocus(50, { id: 't2', text: 'التقرير' });
  insights.logFocus(10, null); // a session aimed at nothing in particular
  s = insights.summary();
  ok('every minute counts for the day', s.minutes === 110, s.minutes);
  ok('every session counts', s.sessions === 4, s.sessions);
  ok('two tasks were worked on', s.onTasks.length === 2, s.onTasks);
  ok('a tie goes to the task returned to more often', s.onTasks[0].id === 't1' && s.onTasks[0].sessions === 2, s.onTasks[0]);
  ok('repeat sessions on one task add up', s.onTasks[0].minutes === 50 && s.onTasks[0].sessions === 2, s.onTasks[0]);
  ok('the task text is kept', s.onTasks[0].text === 'مراجعة GES');
  ok('aimed minutes exclude the loose session', s.aimed === 100, s.aimed);

  insights.logFocus(15, { id: 't1', text: 'مراجعة GES النهائية' });
  ok('a renamed task reads as its new name', insights.summary().onTasks.find((t) => t.id === 't1').text === 'مراجعة GES النهائية');
  ok('and its minutes carry over', insights.summary().onTasks.find((t) => t.id === 't1').minutes === 65);

  section('a task aim that makes no sense');
  disk = {};
  await restart(fakeTasks());
  insights.logFocus(25, { id: '', text: 'no id' });
  ok('no id means no task row', insights.summary().onTasks.length === 0);
  ok('but the minutes still count for the day', insights.summary().minutes === 25);
  insights.logFocus(25, { id: 'x', text: '   ' });
  ok('blank text means no task row either', insights.summary().onTasks.length === 0);
  insights.logFocus(25, 'not an object');
  ok('a non-object aim is ignored', insights.summary().onTasks.length === 0 && insights.summary().minutes === 75);

  section('task focus survives a restart');
  await restart(fakeTasks());
  ok('the day total is still there', insights.summary().minutes === 75, insights.summary().minutes);

  disk = { 'insights.json': { version: 1, focus: { [D(0)]: { minutes: 30, sessions: 1, byTask: {
    good: { text: 'fine', minutes: 30, sessions: 1 },
    blank: { text: '', minutes: 10, sessions: 1 },
    zero: { text: 'nothing', minutes: 0, sessions: 1 },
  } } } } };
  await restart(fakeTasks());
  s = insights.summary();
  ok('a good task row survives the reload', s.onTasks.length === 1 && s.onTasks[0].id === 'good', s.onTasks);
  ok('a blank-text row is dropped', !s.onTasks.some((t) => t.id === 'blank'));
  ok('a zero-minute row is dropped', !s.onTasks.some((t) => t.id === 'zero'));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);

})();
