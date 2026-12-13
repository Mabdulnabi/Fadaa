// Water: the page behind the reminder.
//
// views/water.js owns the count, the day rollover and the goal — it is the thing that nags you,
// so it has to know. This page only shows that state and asks it to change, through waterState()
// and waterSet(). Two counters would mean the page could say seven while the reminder thought
// five, and the one that interrupts you would be the one that was wrong.
(() => {
  const $ = (s) => document.querySelector(s);

  function read() {
    const s = window.waterState?.();
    return { n: s?.n ?? 0, goal: s?.goal ?? 8, everyMin: s?.everyMin ?? 60 };
  }

  function paint() {
    const { n, goal, everyMin } = read();
    const pct = Math.max(0, Math.min(100, Math.round((n / Math.max(1, goal)) * 100)));
    $('#wt-fill').style.height = `${pct}%`;
    $('#wt-pct').textContent = `${pct}%`;
    $('#wt-n').textContent = String(n);
    $('#wt-goal').textContent = n >= goal
      ? `goal reached · ${goal} glasses`
      : `of ${goal} glasses · a glass every ${everyMin} min`;
    // one pip a glass: what you have drunk, and what the day still asks for
    $('#wt-pips').innerHTML = Array.from({ length: Math.max(goal, n) }, (_, i) =>
      `<i class="${i < n ? 'on' : ''}"></i>`).join('');
    $('#wt-undo').disabled = n <= 0;
    $('.wt').classList.toggle('done', n >= goal);
  }

  // logWater() is the same path the reminder's "I drank" button takes: the toast and the
  // celebration at the goal come with it, which is the point of going through it
  $('#wt-drink').addEventListener('click', () => { window.logWater?.(); paint(); });
  $('#wt-undo').addEventListener('click', () => { window.waterSet?.(read().n - 1); paint(); });
  window.addEventListener('island:water', paint);
  window.addEventListener('island:mode', (e) => { if (e.detail?.mode === 'expanded') paint(); });
  window.addEventListener('island:features', paint);

  paint();
})();
