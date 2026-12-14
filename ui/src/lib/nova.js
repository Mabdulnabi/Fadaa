/* The one place that knows what the backend looks like.
 *
 * Everything else asks for data in the shape it renders; this is where that shape meets the two
 * things the panel actually has to talk to:
 *
 *   window.nova       the preload bridge (preload.js) — events and invokes, straight to Rust
 *   window.island*    the handful of values renderer.js owns and will not share ownership of
 *
 * The second one matters more than it looks. Volume and brightness have state, throttles and
 * lock windows in renderer.js, so that a reading arriving from the machine cannot yank a slider
 * out from under a thumb. Reading them from Rust again here would make a second copy of one
 * level, and the two would fight on every poll — the loser being whichever the user is holding.
 * So the panel asks renderer.js, and renderer.js stays the only owner.
 *
 * Nothing in here throws. With no bridge every call resolves to a quiet empty value, so a page
 * can be opened in a plain browser to look at: it shows nothing rather than a stack trace. */

const api = typeof window !== 'undefined' ? window.nova : undefined;

const call = async (path, fallback, ...args) => {
  try {
    const fn = path.split('.').reduce((o, k) => o?.[k], api);
    if (typeof fn !== 'function') return fallback;
    return (await fn(...args)) ?? fallback;
  } catch {
    return fallback;
  }
};

/* The last value of each state feed, so a page that opens between frames is not blank.
 *
 * Several of these feeds are periodic snapshots, not events: stats every few seconds, weather
 * every few minutes. A page that subscribes just after a frame has to wait for the next one, so
 * the System page opened with "—" against processor and memory for seconds at a time — saying
 * "unknown" about something that was known a moment ago. A reading two seconds old is true
 * enough to draw, and the next frame corrects it.
 *
 * Only snapshots are cached. An event is not replayed: handing a newly-mounted page the last
 * notification that arrived would show it as though it had just come in, and bump the unread
 * dot for something the user already saw. */
const last = new Map();
const tapped = new Set();
const SNAPSHOTS = ['onStats', 'onWeather', 'onNetwork', 'onPrivacy', 'onMedia', 'onClipboard', 'onPrayer', 'onFeatures', 'onShelf', 'onTasks', 'onLink', 'onReceive'];

/** Subscribe to a bridge event. Always returns an unsubscribe, even with no bridge, so callers
 *  never have to check before cleaning up. `replay` marks a feed as a state snapshot. */
const on = (name, fn, replay = false) => {
  const sub = api?.[name];
  if (typeof sub !== 'function') return () => {};
  if (replay) {
    if (!tapped.has(name)) {
      tapped.add(name);
      sub((v) => last.set(name, v));
    }
    if (last.has(name)) fn(last.get(name));
  }
  const off = sub(fn);
  return typeof off === 'function' ? off : () => {};
};

/** Subscribe to one of renderer.js's own CustomEvents. */
const onWindow = (name, fn) => {
  if (typeof window === 'undefined') return () => {};
  const h = (e) => fn(e.detail);
  window.addEventListener(name, h);
  return () => window.removeEventListener(name, h);
};

export const bridge = {
  present: !!api,

  // ---- settings ----
  features: () => call('features', {}),
  setFeatures: (patch) => call('setFeatures', null, patch),
  onFeatures: (fn) => on('onFeatures', fn, true),

  /* ---- the radios ----
   * radios() gives back only the kinds this machine has: a desktop with no Bluetooth radio has
   * no `bluetooth` key at all, and that absence is the instruction — do not draw the tile. A
   * switch that cannot do anything is worse than no switch, because it reads as broken. */
  radios: () => call('control.radios', {}),
  setRadio: (kind, state) => call('control.radio', null, kind, state),

  /* Ending the session. Never reached except from a click the user has just made — there is no
   * path to this from a timer, a notification, or a message. */
  power: (action) => call('control.power', null, action),

  // ---- what the machine is doing ----
  /** cpu and ram as 0..1. */
  onStats: (fn) => on('onStats', fn, true),
  onNetwork: (fn) => on('onNetwork', fn, true),
  network: () => call('network', {}),
  onWeather: (fn) => on('onWeather', fn, true),
  onPrivacy: (fn) => on('onPrivacy', fn, true),

  /* ---- the two levels renderer.js owns ---- */
  levels: () => (typeof window !== 'undefined' && window.islandLevels ? window.islandLevels() : { bright: -1, hasBright: false, vol: 0, muted: false }),
  setVolume: (v) => window.islandSetVolume?.(v),

  // brings the window of whatever is playing to the front
  mediaOpen: (exe) => window.nova?.mediaOpen?.(exe),
  // a picture from one of the hosts the app allows, as a data: URL, kept on disk after the first ask
  imageData: (url) => Promise.resolve(window.nova?.store?.image?.(url)).then((r) => (r && r.data) || ''),
  // a site's own mark, by host; the app decides the address, the page only names the site
  faviconData: (host) => Promise.resolve(window.nova?.store?.favicon?.(host)).then((r) => (r && r.data) || ''),
  setBrightness: (v) => window.islandSetBrightness?.(v),
  onLevels: (fn) => onWindow('island:levels', fn),

  // ---- the clipboard the app already keeps; the panel never holds a second copy ----
  system: {
    snapshot: () => call('system.snapshot', {}),
    copyClip: (i) => call('system.copyClip', null, i),
    clearClips: () => call('system.clearClips', null),
    /* An entry is stored truncated when it is long; `clipFull` fetches the whole thing, and is
       only asked for when something is actually going to be done with it. */
    clipFull: (i) => call('system.clipFull', null, i),
    pinClip: (i, on) => call('system.pinClip', null, i, on),
  },
  onClipboard: (fn) => on('onClipboard', fn, true),

  // ---- per-app audio ----
  mixer: {
    list: () => call('mixer.list', []),
    set: (pid, level) => call('mixer.set', null, pid, level),
    mute: (pid, state) => call('mixer.mute', null, pid, state),
  },

  // ---- other apps' notifications ----
  onAppNotify: (fn) => on('onAppNotify', fn),
  appNotifyOpen: (id) => call('appNotifyOpen', null, id),

  // ---- prayer, media, tasks ----
  prayer: () => call('prayerSnapshot', {}),
  onPrayer: (fn) => on('onPrayer', fn, true),
  onMedia: (fn) => on('onMedia', fn, true),
  mediaCmd: (cmd) => api?.mediaCmd?.(cmd),
  tasks: () => call('tasksList', []),
  onTasks: (fn) => on('onTasks', fn, true),
  taskDone: (id, done) => api?.taskDone?.(id, done),
  taskSnooze: (id, minutes) => api?.taskSnooze?.(id, minutes),
  tasksOpen: () => api?.tasksOpen?.(),

  /* The shelf. `startDrag` hands the drag to the app, which is the only one that can give a
     real file to another window — a drag started by the page could only carry the page's own
     data, which is no use to the thing you are dropping it on. */
  shelf: {
    list: () => call('shelf.list', []),
    remove: (p) => api?.shelf?.remove?.(p),
    clear: () => api?.shelf?.clear?.(),
    open: (p) => api?.shelf?.open?.(p),
    reveal: (p) => api?.shelf?.reveal?.(p),
    startDrag: (p) => api?.shelf?.startDrag?.(p),
  },
  onShelf: (fn) => on('onShelf', fn, true),

  // ---- what we keep ourselves ----
  store: {
    get: (ns, key, fallback = null) => call('store.get', fallback, ns, key),
    set: (ns, key, value) => call('store.set', null, ns, key, value),
  },

  /* The island tells everyone when a plugin is installed, removed or switched -- the tabs a
     plugin brings have to come and go with it the moment it happens, not the next time the
     panel is looked away from. */
  onPlugins: (fn) => on('onPlugins', fn, true),
  // the Radio window, where a station or a reciter's surah is chosen
  radioOpen: () => api?.radioOpen?.(),
  // ---- plugins: what is installed, and switching one off without leaving the island ----
  plugins: () => call('plugins', []),
  /* Everything installed, switched on or not -- active() only reports the ones that are on, and
     a row that vanishes when you switch it off is no way to switch it back. */
  pluginsInstalled: async () => {
    const r = await call('pluginsList', null);
    const all = Array.isArray(r?.plugins) ? r.plugins : [];
    return all.filter((p) => p.installed);
  },
  pluginEnable: (id, on) => api?.pluginEnable?.(id, on),
  /* The Research Memory window. The island cannot be typed into -- its window never takes the
     keyboard -- so a record is written there, and the panel only shows what is written. */
  researchOpen: () => call('researchOpen', null),

  /* فضاء Link. Reading and two verbs: the panel never reads the clipboard and never names a
     file -- it says "send what I copied" and "send files", and the app decides what that means.
     Pairing needs a code read off two screens, so that lives in the Link window. */
  link: {
    state: () => call('linkState', {}),
    open: () => api?.linkOpen?.(),
    connect: (id) => api?.linkConnect?.(id),
    sendClip: () => call('linkSendClip', false),
    sendFiles: () => call('linkSendFiles', false),
    reveal: (p) => api?.linkReveal?.(p),
  },
  onLink: (fn) => on('onLink', fn, true),

  /* Receive from Phone, shared by فضاء Link and the File Shelf. The panel asks for it to be
     opened and closed and draws what comes back; the address, the token and the five minutes
     are the app's, because they are what makes the open port safe. */
  receive: {
    state: () => call('receiveState', {}),
    start: (into) => call('receiveStart', false, into),
    stop: () => call('receiveStop', null),
    /* What arrived, kept past the five minutes the port was open for, and what can be done with
       it. A path is only ever named back to the app, which refuses any it did not write. */
    inbox: () => call('receiveInbox', {}),
    open: (p) => call('receiveOpen', null, p),
    reveal: (p) => call('receiveReveal', null, p),
    forget: (id) => call('receiveForget', null, id),
    clear: () => call('receiveClear', null),
    toNote: (t) => call('receiveToNote', false, t),
    /* ...and the way back: what this PC puts on the page for the phone to take. */
    offerClip: () => call('receiveOfferClip', false),
    offerFiles: () => call('receiveOfferFiles', false),
    unoffer: (id) => call('receiveUnoffer', null, id),
    /* Downloads or the File Shelf, while the window is open: only where the next file is
       written, so the token, the QR and the clock are untouched. */
    into: (v) => call('receiveInto', null, v),
  },
  onReceive: (fn) => on('onReceive', fn, true),
  copyText: (t) => api?.copyText?.(t),

  /* Text out as a file the person keeps. The app picks the folder and cleans the name; this
     only says what to call it and what is in it. Returns the path, or '' if it did not go. */
  exportText: async (name, body) => {
    const r = await call('exportText', null, name, body);
    return (r && r.path) || '';
  },

  openSettings: () => api?.openSettings?.(),

  /* ---- the battery ----
   * Not through the bridge: the WebView already has it, and a reading that crosses the process
   * boundary is a reading that can be stale. Returns an unsubscribe like everything else here. */
  onBattery(fn) {
    if (typeof navigator === 'undefined' || !navigator.getBattery) return () => {};
    let cancelled = false;
    let detach = () => {};
    navigator.getBattery().then((b) => {
      if (cancelled) return;
      const emit = () => fn({ percent: Math.round(b.level * 100), charging: b.charging });
      b.addEventListener('levelchange', emit);
      b.addEventListener('chargingchange', emit);
      detach = () => { b.removeEventListener('levelchange', emit); b.removeEventListener('chargingchange', emit); };
      emit();
    });
    return () => { cancelled = true; detach(); };
  },
};

/* Start recording the snapshot feeds now, not when a page first asks for one.
 *
 * Without this the cache above is always empty on the page that needs it most: nothing listens
 * to stats until the System page mounts, so the recorder starts at the same moment as the page
 * it was meant to have data ready for. Attaching at load means the panel is holding a current
 * reading of every snapshot feed before any page opens, and a page that opens between frames
 * draws immediately. Each tap only stores a value, so an unopened page costs nothing. */
for (const name of SNAPSHOTS) on(name, () => {}, true);

export default bridge;
