// The character: for a moment the island itself becomes one, with a card beside it — the adhan,
// a glass of water, a focus session. There is no mascot and no limbs: the island morphs into an
// upright capsule, keeps its own theme surface, and the two capsule eyes carry the expression.
// The island's own morph does the transformation; the face, the tone and the props arrive after it.
//
//   playScene({ mood: 'idle' | 'focus' | 'done' | 'alert' | 'sleep',
//               tone: 'gold' | 'water' | 'focus',   // the eye and limb colour
//               props: ['cap', 'rug', 'band', 'laptop', 'glass'],
//               arms: 'rest' | 'fold' | 'type' | 'hold',
//               badge, title, quran, sub (html), ms,
//               lang: 'ar' (right-to-left card; English otherwise),
//               button: { label, onClick },
//               onClose (closed with × or timed out, not by the button) })
//
// Returns false when there is no room (a side-docked island), so the caller can fall back to a
// toast. sceneShowing() and endScene() are the other two halves of the API.
(() => {
  const card = $('#scene-card');
  const face = $('.ch-face');
  const bar = $('.sc-bar b');
  const PROPS = ['cap', 'rug', 'band', 'laptop', 'glass'];
  const ARMS = ['rest', 'fold', 'type', 'hold'];
  const MOODS = ['idle', 'focus', 'done', 'alert', 'sleep'];
  const TONES = ['gold', 'water', 'focus'];
  let total = 0;
  let current = null;
  let lastTick = Date.now();

  function classes(on, s) {
    island.classList.toggle('scene', on);
    for (const p of PROPS) island.classList.toggle(`p-${p}`, on && !!s.props?.includes(p));
    for (const a of ARMS) island.classList.toggle(`arms-${a}`, on && (s.arms || 'rest') === a);
    for (const m of MOODS) island.classList.toggle(`mood-${m}`, on && (s.mood || 'idle') === m);
    for (const t of TONES) island.classList.toggle(`tone-${t}`, on && (s.tone || 'gold') === t);
    island.classList.toggle('glow-on', on && !light());
  }

  function end(how = 'closed') {
    if (!current) return;
    if (how !== 'button') current.onClose?.();
    state.sceneUntil = 0;
    card.classList.remove('on');
    render();
    const s = current;
    current = null;
    // let the island morph back before the face, tone and props go
    setTimeout(() => { if (!current) classes(false, s); }, 420);
  }

  window.playScene = (s) => {
    if (anchor.vertical) return false; // no room beside a side-docked island
    current = s;
    classes(true, s);
    card.className = `scene-card ${TONES.includes(s.tone) ? s.tone : 'gold'}`;
    card.lang = s.lang || 'en';
    card.dir = s.lang === 'ar' ? 'rtl' : 'ltr';
    $('#sc-badge').textContent = s.badge || '';
    const title = $('#sc-title');
    title.textContent = s.title || '';
    title.classList.toggle('quran', !!s.quran);
    $('#sc-sub').innerHTML = s.sub || '';
    const btn = $('#sc-btn');
    btn.hidden = !s.button;
    if (s.button) btn.textContent = s.button.label;
    total = s.ms || 30000;
    state.sceneUntil = Date.now() + total;
    bar.style.width = '100%';
    state.hover = false;
    render();
    positionIsland();
    requestAnimationFrame(() => card.classList.add('on'));
    return true;
  };
  window.sceneShowing = () => !!current;
  window.endScene = end;

  $('#sc-close').addEventListener('click', (e) => { e.stopPropagation(); end(); });
  $('#sc-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    const fn = current?.button?.onClick;
    end('button');
    fn?.();
  });

  // the eyes follow the cursor while the character is up, the same way they do in the idle pill
  const pupils = [...$$('.ch-face .eye b')];
  bridge.onNear((n) => {
    if (!current || !n) return;
    const d = Math.hypot(n.dx, n.dy) || 1;
    const k = Math.min(1, d / 140);
    pupils.forEach((p) => {
      p.style.setProperty('--px', `${((n.dx / d) * 3 * k).toFixed(2)}px`);
      p.style.setProperty('--py', `${((n.dy / d) * 3 * k).toFixed(2)}px`);
    });
  });

  // the countdown, paused while the mouse rests on the card
  setInterval(() => {
    const now = Date.now();
    const dt = now - lastTick;
    lastTick = now;
    if (!current) return;
    if (state.hover) state.sceneUntil += dt;
    if (now >= state.sceneUntil) return end();
    bar.style.width = `${Math.max(0, (state.sceneUntil - now) / total) * 100}%`;
  }, 250);

  // blinking: not while the eyes are shut anyway (asleep) or animations are off
  (function blink() {
    if (current && current.mood !== 'sleep' && !state.features.noAnimations) {
      face.classList.add('blink');
      setTimeout(() => face.classList.remove('blink'), 130);
      if (current.mood === 'done' && Math.random() < 0.5) setTimeout(() => {
        face.classList.add('blink');
        setTimeout(() => face.classList.remove('blink'), 130);
      }, 260);
    }
    setTimeout(blink, 2600 + Math.random() * 3200);
  })();
})();
