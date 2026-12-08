// The eyes: two capsule bars in the idle pill. They are not a face — they are a 7×20px shape
// whose size and colour carry the state, which is why they stay readable at that size and cost
// almost nothing to animate. Everything is a CSS transition on width / height / border-radius /
// transform; the only JavaScript that runs per movement is the cursor follow, and the main
// process already throttles that to the island's own polling rate.
//
// The six states, highest priority first:
//
//   busy    something is downloading   #36b5ec  a slow sine, the two bars out of phase
//   alert   a task's time has passed   #fbbf24  8×22, standing tall
//   done    a task was just finished   #4ade80  a double blink, then back
//   focus   a focus session is running #36b5ec  9×8, a narrowed stare
//   asleep  nobody at the computer     #3f4654  14×4, two flat lines
//   idle    the usual                  #36b5ec  7×20, following the cursor, blinking now and then
//
// The eyes are always on the bar, in the middle slot, with the rotating info either side of them
// (docs/the-bar.md). They are the one thing that never moves, which is what makes them somewhere
// to look and, later, somewhere to click.
(() => {
  const AWAY_S = 300; // this long without touching the PC counts as away
  const DONE_MS = 1600;
  const ALERT_MS = 6000;
  const MAX_TRAVEL = 2.5;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const STATES = ['busy', 'alert', 'done', 'focus', 'asleep'];

  const eyes = $('.eyes');
  const bars = [...$$('.eye')];

  let idleFor = 0;
  let busy = 0;
  let doneUntil = 0;
  let alertUntil = 0;
  let lateTasks = false;
  let shown = '';

  const focusing = () => state.timer?.phase === 'focus' && state.timer.running;

  // which state wins right now, or '' for the plain one
  function pick() {
    const now = Date.now();
    if (busy > 0) return 'busy';
    if (now < alertUntil || lateTasks) return 'alert';
    if (now < doneUntil) return 'done';
    if (focusing()) return 'focus';
    if (idleFor >= AWAY_S) return 'asleep';
    return '';
  }

  function apply() {
    const st = pick();
    // the vertical pill has no room for three slots, so it keeps the old behaviour: no eyes
    const want = feat('eyes') && !light() && !anchor.vertical && lastMode === 'idle';
    island.classList.toggle('eyes', !!want);
    for (const s of STATES) island.classList.toggle(`eyes-${s}`, want && st === s);
    if (st !== shown) {
      shown = st;
      // a state that ends on its own needs a nudge to come back down
      if (st === 'done' || st === 'alert') setTimeout(apply, DONE_MS);
    }
  }

  // ---- following the cursor ----
  // The bar itself moves, not a pupil inside it: at 7px wide there is no room for one, and a
  // whole shape leaning towards you reads better than a dot.
  bridge.onNear((n) => {
    if (!n) {
      eyes.style.removeProperty('--px');
      eyes.style.removeProperty('--py');
      island.style.removeProperty('--mx');
      island.style.removeProperty('--my');
      return;
    }
    const d = Math.hypot(n.dx, n.dy) || 1;
    const offset = Math.min(MAX_TRAVEL, d / 48);
    const px = (n.dx / d) * offset;
    const py = (n.dy / d) * offset;
    eyes.style.setProperty('--px', `${px.toFixed(2)}px`);
    eyes.style.setProperty('--py', `${py.toFixed(2)}px`);
    // the Liquid theme's specular highlight is lit from wherever the cursor is, which is the one
    // thing that makes glass read as glass rather than as blur. It reads the same cursor the eyes
    // do, so it adds no polling of its own; every other theme ignores --mx / --my.
    const mx = 50 + clamp(n.dx / 3, -55, 55);
    const my = 20 + clamp(n.dy / 3, -60, 60);
    island.style.setProperty('--mx', `${mx.toFixed(1)}%`);
    island.style.setProperty('--my', `${my.toFixed(1)}%`);
    // no apply() here: what the eyes show no longer depends on where the cursor is, and this
    // runs at the island's polling rate
  });

  // ---- blinking ----
  // Not while asleep (they are already shut) and not while busy (the wave owns the height).
  function blink(times = 1) {
    if (!island.classList.contains('eyes')) return;
    eyes.classList.add('blink');
    setTimeout(() => {
      eyes.classList.remove('blink');
      if (times > 1) setTimeout(() => blink(times - 1), 130);
    }, 130);
  }
  (function loop() {
    const quiet = island.classList.contains('eyes-asleep') || island.classList.contains('eyes-busy');
    if (island.classList.contains('eyes') && !quiet && !state.features.noAnimations) {
      blink(Math.random() < 0.2 ? 2 : 1);
    }
    setTimeout(loop, 2400 + Math.random() * 3600);
  })();

  // ---- where the states come from ----
  // how long since the PC was last touched, which the system bridge sends with every media update
  bridge.onMedia((m) => {
    if (typeof m.idle !== 'number') return;
    const was = idleFor >= AWAY_S;
    idleFor = m.idle;
    if (was !== (idleFor >= AWAY_S)) apply();
  });

  // a task was ticked off: the right eye winks twice in green
  window.addEventListener('island:task-done', () => {
    doneUntil = Date.now() + DONE_MS;
    apply();
    setTimeout(() => blink(2), 120);
  });

  // a task whose time has passed, straight from the day main just sent
  bridge.onTasks((snap) => {
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const late = snap.items.some((t) => {
      if (!t.due || t.done) return false;
      const [h, m] = t.due.split(':').map(Number);
      return h * 60 + m < mins;
    });
    if (late !== lateTasks) {
      lateTasks = late;
      apply();
    }
  });

  // anything slow and visible can borrow the eyes while it runs
  window.eyesBusy = (on) => {
    busy = Math.max(0, busy + (on ? 1 : -1));
    apply();
  };
  // and anything can ask for a moment's attention
  window.eyesAlert = () => {
    alertUntil = Date.now() + ALERT_MS;
    apply();
  };

  bridge.onHover(apply);
  window.addEventListener('island:features', apply);
  window.addEventListener('island:mode', apply);
  window.addEventListener('island:timer', apply);
  // the focus session starting and stopping is not an event yet, so look now and then
  setInterval(apply, 2000);
})();
