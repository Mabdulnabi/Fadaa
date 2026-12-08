// The task store's tests, unchanged in substance: the same assertions that ran against the main
// process now run against the page module, over a plain variable instead of a file. If these pass,
// the move changed nothing a user can feel.
const path = require('path');
const { createTasks } = require(path.resolve(__dirname, 'tasks-store.js'));

// what the generic store channel does, in memory
let disk = null;
const io = {
  load: () => (disk === null ? null : JSON.parse(JSON.stringify(disk))),
  save: (d) => { disk = JSON.parse(JSON.stringify(d)); },
  changed: () => {},
  log: () => {},
};

let tasks = null;

(async () => {
  let pass = 0, fail = 0;
  function ok(name, cond, extra) {
    if (cond) { pass++; console.log('  PASS ' + name); }
    else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
  }
  const section = (t) => console.log('\n' + t);

  const D = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const today = D(0);
  const reboot = async () => {
    if (tasks) tasks.stop();
    tasks = createTasks(io);
    await tasks.start();
  };

  // ---------------------------------------------------------------- one-off tasks
  section('one-off tasks');
  disk = null;
  await reboot();
  tasks.add('اكتب التقرير');
  tasks.add('اتصل بالدكتور');
  let snap = tasks.snapshot();
  ok('two tasks on today', snap.total === 2 && snap.day === today, snap);
  ok('both start unfinished', snap.done === 0);
  ok('order follows the order added', snap.items[0].text === 'اكتب التقرير');

  const first = snap.items[0].id;
  tasks.setDone(first, today, true);
  snap = tasks.snapshot();
  ok('ticking marks it done', snap.done === 1 && snap.items.find((t) => t.id === first).done);
  ok('doneAt is stamped', typeof snap.items.find((t) => t.id === first).doneAt === 'number');

  tasks.setDone(first, today, false);
  ok('unticking clears it', tasks.snapshot().done === 0);

  tasks.edit(first, 'اكتب التقرير النهائي');
  ok('edit changes the text', tasks.snapshot().items.find((t) => t.id === first).text === 'اكتب التقرير النهائي');

  tasks.add('   ');
  ok('blank text is refused', tasks.snapshot().total === 2);

  tasks.remove(first);
  ok('remove drops it', tasks.snapshot().total === 1);

  // ---------------------------------------------------------------- persistence
  section('persistence');
  const before = tasks.snapshot().items.map((t) => t.text);
  await reboot();
  ok('survives a restart', JSON.stringify(tasks.snapshot().items.map((t) => t.text)) === JSON.stringify(before));

  // ---------------------------------------------------------------- carry-forward
  section('carry-forward');
  disk = {
    version: 1,
    tasks: [
      { id: 'a', text: 'unfinished yesterday', day: D(-1), done: false, carried: 0, order: 0, created: 1 },
      { id: 'b', text: 'finished yesterday', day: D(-1), done: true, doneAt: 1, carried: 0, order: 1, created: 2 },
      { id: 'c', text: 'unfinished three days ago', day: D(-3), done: false, carried: 2, order: 2, created: 3 },
      { id: 'd', text: 'already today', day: today, done: false, carried: 0, order: 3, created: 4 },
    ],
    series: [], log: {},
  };
  await reboot();
  snap = tasks.snapshot();
  const byId = Object.fromEntries(snap.items.map((t) => [t.id, t]));
  ok('unfinished task moves to today', !!byId.a, snap.items.map((t) => t.id));
  ok('its slip is counted', byId.a.carried === 1, byId.a && byId.a.carried);
  ok('a three-day slip adds three', byId.c && byId.c.carried === 5, byId.c && byId.c.carried);
  ok('a finished task stays on its day', !byId.b);
  ok("today's own task is untouched", byId.d && byId.d.carried === 0);
  ok('the carried count is reported', snap.carried === 2, snap.carried);

  // ticking a carried task on a later day keeps it on the day it was finished
  tasks.setDone('a', today, true);
  ok('ticked today, filed under today', tasks.snapshot().items.find((t) => t.id === 'a').day === today);

  // ---------------------------------------------------------------- daily repeats
  section('daily repeats');
  disk = { version: 1, tasks: [], series: [], log: {} };
  await reboot();
  tasks.add('أذكار الصباح', { repeat: { every: 'day', interval: 1 } });
  ok('a daily task shows today', tasks.snapshot().total === 1);
  ok('it shows tomorrow too', tasks.snapshot(D(1)).total === 1);
  ok('it shows in a week too', tasks.snapshot(D(7)).total === 1);
  ok('not before it started', tasks.snapshot(D(-1)).total === 0);

  const sid = tasks.snapshot().items[0].id;
  tasks.setDone(sid, today, true);
  ok("ticking today marks today", tasks.snapshot(today).items[0].done === true);
  ok('tomorrow is still open', tasks.snapshot(D(1)).items[0].done === false);

  tasks.add('كل تاني يوم', { repeat: { every: 'day', interval: 2 } });
  ok('every other day: on', tasks.snapshot(D(2)).total === 2, tasks.snapshot(D(2)).total);
  ok('every other day: off', tasks.snapshot(D(1)).total === 1, tasks.snapshot(D(1)).total);

  // ---------------------------------------------------------------- weekly repeats
  section('weekly repeats');
  disk = { version: 1, tasks: [], series: [], log: {} };
  await reboot();
  const dow = new Date().getDay();
  tasks.add('اجتماع أسبوعي', { repeat: { every: 'week', interval: 1, days: [dow] } });
  ok('shows on its weekday', tasks.snapshot(today).total === 1);
  ok('shows next week', tasks.snapshot(D(7)).total === 1);
  ok('not on the other days', tasks.snapshot(D(1)).total === 0 && tasks.snapshot(D(3)).total === 0);

  // ---------------------------------------------------------------- monthly repeats
  section('monthly repeats, including short months');
  disk = {
    version: 1, tasks: [],
    series: [{ id: 'm', text: 'إيجار', repeat: { every: 'month', interval: 1 }, order: 0, from: '2026-01-31', created: 1 }],
    log: {},
  };
  await reboot();
  ok('31 January', tasks.snapshot('2026-01-31').total === 1);
  ok('February falls back to the 28th', tasks.snapshot('2026-02-28').total === 1);
  ok('not 27 February', tasks.snapshot('2026-02-27').total === 0);
  ok('31 March', tasks.snapshot('2026-03-31').total === 1);
  ok('April falls back to the 30th', tasks.snapshot('2026-04-30').total === 1);

  // ---------------------------------------------------------------- reorder
  section('reorder');
  disk = { version: 1, tasks: [], series: [], log: {} };
  await reboot();
  tasks.add('one'); tasks.add('two'); tasks.add('three');
  let ids = tasks.snapshot().items.map((t) => t.id);
  tasks.reorder([ids[2], ids[0], ids[1]]);
  ok('the new order sticks', JSON.stringify(tasks.snapshot().items.map((t) => t.text)) === '["three","one","two"]',
     tasks.snapshot().items.map((t) => t.text));
  await reboot();
  ok('the order survives a restart', tasks.snapshot().items[0].text === 'three');

  // ---------------------------------------------------------------- removing a series
  section('removing a series');
  disk = { version: 1, tasks: [], series: [], log: {} };
  await reboot();
  tasks.add('ورد يومي', { repeat: { every: 'day', interval: 1 } });
  const rid = tasks.snapshot().items[0].id;
  tasks.setDone(rid, today, true);
  tasks.setDone(rid, D(-0), true);
  tasks.remove(rid);
  ok('the series is gone', tasks.snapshot().total === 0);
  ok('its ticked days are gone too', Object.keys(tasks.all().log).length === 0, tasks.all().log);

  // ---------------------------------------------------------------- a file someone edited
  section('a tasks.json someone edited by hand');
  disk = {
    version: 1,
    tasks: [
      { id: 'ok', text: 'good', day: today, order: 0, created: 1 },
      { id: 'x1', text: 'no day', order: 1 },
      { id: 'x2', text: '', day: today, order: 2 },
      { id: 'x3', text: 'bad day', day: '9999-99-99', order: 3 },
      'not an object',
      null,
    ],
    series: [
      { id: 's1', text: 'no repeat', order: 0 },
      { id: 's2', text: 'nonsense repeat', repeat: { every: 'fortnight' }, order: 1 },
    ],
    log: { 'ghost@2026-01-01': { done: true }, 'bad-key': { done: true } },
  };
  await reboot();
  ok('only the good task survives', tasks.snapshot().total === 1, tasks.snapshot().items);
  ok('broken series are dropped', tasks.all().series.length === 0);
  ok('orphan log entries are dropped', Object.keys(tasks.all().log).length === 0);

  const long = 'x'.repeat(900);
  tasks.add(long);
  ok('very long text is cut to 500', tasks.snapshot().items.find((t) => t.text.startsWith('x')).text.length === 500);


  // ---------------------------------------------------------------- the Inbox
  section('the Inbox');
  disk = { version: 1, tasks: [], series: [], log: {} };
  await reboot();
  tasks.add('فكرة لسه مالهاش ميعاد', { day: null });
  tasks.add('مهمة النهاردة');
  ok('an Inbox task is not on today', tasks.snapshot().total === 1, tasks.snapshot().items.map((t) => t.text));
  ok('it waits in the Inbox', tasks.inbox().length === 1 && tasks.inbox()[0].day === null);

  const inboxId = tasks.inbox()[0].id;
  tasks.move(inboxId, D(2));
  ok('moving it out lands it on the day', tasks.snapshot(D(2)).total === 1);
  ok('the Inbox is empty again', tasks.inbox().length === 0);
  tasks.move(inboxId, null);
  ok('moving it back empties the day', tasks.snapshot(D(2)).total === 0 && tasks.inbox().length === 1);

  disk = {
    version: 1,
    tasks: [{ id: 'i', text: 'waiting', day: null, done: false, carried: 0, order: 0, created: 1 }],
    series: [], log: {},
  };
  await reboot();
  ok('carry-forward leaves the Inbox alone', tasks.inbox().length === 1 && tasks.inbox()[0].carried === 0);
  ok('an Inbox task never shows on a day', tasks.snapshot().total === 0);

  // ---------------------------------------------------------------- moving between days
  section('moving between days');
  disk = { version: 1, tasks: [], series: [], log: {} };
  await reboot();
  tasks.add('اتنقلت');
  const mid = tasks.snapshot().items[0].id;
  tasks.move(mid, D(3));
  ok('it leaves today', tasks.snapshot().total === 0);
  ok('and arrives on the new day', tasks.snapshot(D(3)).total === 1);
  ok('moving on purpose clears the slip count', tasks.snapshot(D(3)).items[0].carried === 0);

  tasks.setDone(mid, D(3), true);
  tasks.move(mid, D(4));
  ok('moving a finished task reopens it', tasks.snapshot(D(4)).items[0].done === false);

  tasks.add('متكررة', { repeat: { every: 'day', interval: 1 } });
  const serId = tasks.snapshot().items.find((t) => t.kind === 'series').id;
  ok('a series cannot be moved onto a day', tasks.move(serId, D(1)) === false);
  ok('a move to a nonsense day is refused', tasks.move(mid, 'not-a-day') === false);

  // ---------------------------------------------------------------- the week view
  section('the week view');
  disk = { version: 1, tasks: [], series: [], log: {} };
  await reboot();
  tasks.add('today');
  tasks.add('in three days', { day: D(3) });
  tasks.add('next week', { day: D(9) });
  tasks.add('inbox one', { day: null });
  tasks.add('ورد يومي', { repeat: { every: 'day', interval: 1 } });
  const w = tasks.week();
  ok('seven days are returned', w.days.length === 7, w.days.length);
  ok('it starts today', w.days[0].day === today && w.from === today);
  ok('today has its task and the daily series', w.days[0].total === 2, w.days[0].items.map((t) => t.text));
  ok('day three has its task and the series', w.days[3].total === 2, w.days[3].items.map((t) => t.text));
  ok('a task past the week is left out', !w.days.some((d) => d.items.some((t) => t.text === 'next week')));
  ok('the Inbox rides along', w.inbox.length === 1 && w.inbox[0].text === 'inbox one');
  ok('a week can start elsewhere', tasks.week(D(9), 3).days[0].day === D(9));
  ok('and that week sees the later task', tasks.week(D(9), 3).days[0].items.some((t) => t.text === 'next week'));


  // ---------------------------------------------------------------- renaming
  section('renaming');
  disk = { version: 1, tasks: [], series: [], log: {} };
  await reboot();
  tasks.add('الاسم القديم');
  const renameId = tasks.snapshot().items[0].id;
  ok('a rename takes', tasks.edit(renameId, 'الاسم الجديد') === true);
  ok('the text changed', tasks.snapshot().items[0].text === 'الاسم الجديد');
  await reboot();
  ok('it survives a restart', tasks.snapshot().items[0].text === 'الاسم الجديد');

  ok('blank is refused', tasks.edit(renameId, '   ') === false);
  ok('and the old text stays', tasks.snapshot().items[0].text === 'الاسم الجديد');
  ok('an unknown id is refused', tasks.edit('nope', 'x') === false);
  tasks.edit(renameId, '  مسافات زيادة  ');
  ok('the text is trimmed', tasks.snapshot().items[0].text === 'مسافات زيادة');
  tasks.edit(renameId, 'y'.repeat(900));
  ok('a very long rename is cut to 500', tasks.snapshot().items[0].text.length === 500);

  // renaming a repeating task renames the series, so every day shows the new name
  tasks.add('ورد', { repeat: { every: 'day', interval: 1 } });
  const serRename = tasks.snapshot().items.find((t) => t.kind === 'series').id;
  ok('a series renames too', tasks.edit(serRename, 'ورد المغرب') === true);
  ok('today shows the new name', tasks.snapshot().items.find((t) => t.kind === 'series').text === 'ورد المغرب');
  ok('and so does tomorrow', tasks.snapshot(D(1)).items.find((t) => t.kind === 'series').text === 'ورد المغرب');

  // a rename must not disturb anything else about the task
  disk = { version: 1, tasks: [], series: [], log: {} };
  await reboot();
  tasks.add('مهمة 6:30');
  const keepId = tasks.snapshot().items[0].id;
  tasks.setDone(keepId, today, true);
  tasks.edit(keepId, 'مهمة تانية');
  const after = tasks.snapshot().items[0];
  ok('it stays finished', after.done === true);
  ok('it keeps its day', after.day === today);
  ok('it keeps its id', after.id === keepId);

  tasks.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);

})();
