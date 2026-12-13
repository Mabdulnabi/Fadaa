import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check, ChevronDown, Clock3, ExternalLink, ListMusic, Music, Pause,
  PictureInPicture2, Play, Quote, Radio, RefreshCw, SkipBack, SkipForward,
  Volume1, Volume2, VolumeX,
} from 'lucide-react';
import bridge from '../lib/nova';
import Slider from '../ui/Slider';

/* What is playing, the app playing it, and its words.
 *
 * Three things here are not as simple as they look.
 *
 * The position. The feed arrives every half second or so, which is nowhere near often enough for
 * a bar that has to look like it is moving. So the reported position is treated as a reading at
 * a moment — `pos` paired with the clock time it arrived — and the bar is drawn from that plus
 * however long ago that was. The same trick renderer.js uses, for the same reason.
 *
 * The play button. Players take around half a second to report that they started, and a button
 * that stays on "play" for half a second after you pressed it reads as a button that did not
 * work — so you press it again, and now you have paused it. It shows the new state at once and
 * holds that until the player agrees or two seconds pass.
 *
 * The lyrics. They are not fetched here. views/lyrics.js owns them, and this page reads through
 * window.islandLyrics() and the island:lyrics event — so the island and the mini player show the
 * same words, and changing track costs one lookup rather than one per window. */

const HOLD_MS = 2000;

const TIME = 'text-[11px] font-semibold tracking-tight text-white/50 w-9 shrink-0 tabular-nums select-none';

const fmt = (s) => {
  if (!(s > 0)) return '0:00';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

/* The tile for the thing playing: the site's own colour behind a play mark, which for most of
 * these is the mark -- YouTube is a red rounded square with a white triangle in it.
 *
 * Drawn here from a colour and a shape rather than carrying anybody's logo file around: the
 * point is that the source is recognisable at a glance, and the colour does that. Anything not
 * on the list keeps the island's own amber. */
/* Where each site keeps its own mark. The favicon is the real logo, served by the people whose
 * logo it is, so nothing is drawn by hand here and no asset of anybody's lives in this repo.
 * It comes back through the app, from a host on a list the page cannot widen, and is kept on
 * disk after the first time. */
const SITE = {
  YouTube: ['#FF0000', 'https://www.youtube.com/favicon.ico'],
  SoundCloud: ['#FF5500', 'https://soundcloud.com/favicon.ico'],
  Spotify: ['#1DB954', 'https://open.spotify.com/favicon.ico'],
  Anghami: ['#7F32E8', 'https://play.anghami.com/favicon.ico'],
  Deezer: ['#A238FF', 'https://www.deezer.com/favicon.ico'],
  'Apple Music': ['#FA243C', 'https://music.apple.com/favicon.ico'],
  TIDAL: ['#FFFFFF', 'https://listen.tidal.com/favicon.ico'],
  Bandcamp: ['#629AA9', 'https://bandcamp.com/favicon.ico'],
  Mixcloud: ['#5000FF', 'https://www.mixcloud.com/favicon.ico'],
  Audiomack: ['#FFA200', 'https://audiomack.com/favicon.ico'],
  Twitch: ['#9146FF', 'https://www.twitch.tv/favicon.ico'],
  Vimeo: ['#1AB7EA', 'https://vimeo.com/favicon.ico'],
  Netflix: ['#E50914', 'https://www.netflix.com/favicon.ico'],
  Shahid: ['#00A8E1', 'https://shahid.mbc.net/favicon.ico'],
};
const siteIcons = new Map();

function useSiteIcon(site) {
  const [icon, setIcon] = useState(() => siteIcons.get(site) || '');
  useEffect(() => {
    const url = (SITE[site] || [])[1];
    if (!url) { setIcon(''); return; }
    if (siteIcons.has(site)) { setIcon(siteIcons.get(site)); return; }
    let live = true;
    Promise.resolve(bridge.imageData?.(url)).then((d) => {
      if (!d) return;
      siteIcons.set(site, d);
      if (live) setIcon(d);
    });
    return () => { live = false; };
  }, [site]);
  return icon;
}

/* "PotPlayerMini64.exe" -> "PotPlayer": the executable is what the feed knows, not what it is
 * called. For a browser even the tidied name is the wrong answer -- nobody puts on a browser --
 * so the feed also sends the site it is playing from, and that wins when it knows one. */
const appName = (s) => String(s || '')
  .replace(/\.exe$/i, '')
  .replace(/(?:Mini)?\d*(?:64|32)$/i, '')
  .replace(/[._-]+/g, ' ')
  .trim() || 'Unknown';

export default function NowPlaying() {
  const [m, setM] = useState(null);
  const [now, setNow] = useState(0);
  const at = useRef(0);
  const lock = useRef(null);
  const [seek, setSeek] = useState(null); // non-null while a thumb is down on the bar
  // the cover views/artwork.js found by name, for the many tracks Windows gives none for
  const [cover, setCover] = useState(() => window.islandArtwork?.() || '');
  useEffect(() => {
    const on = () => setCover(window.islandArtwork?.() || '');
    window.addEventListener('island:artwork', on);
    return () => window.removeEventListener('island:artwork', on);
  }, []);
  const [levels, setLevels] = useState(() => bridge.levels?.() || {});
  const [lyr, setLyr] = useState(() => window.islandLyrics?.() || null);
  const [recent, setRecent] = useState(() => window.islandRecent?.() || []);
  const [showLyrics, setShowLyrics] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const off = bridge.onMedia((next) => {
      if (!next || next.error) return;
      at.current = performance.now();
      const l = lock.current;
      setM((prev) => {
        /* The feed sends `thumb` only on the tick it changes — every later line leaves the key
         * out entirely, and on a track change it sends "" on purpose. So the art has to be
         * carried forward, or it appears for one frame and then disappears. renderer.js gets
         * this for free by only ever writing to the <img> when a thumbnail arrives. */
        const art = next.thumb === undefined ? prev?.thumb ?? window.islandThumb?.() : next.thumb;
        if (l && Date.now() < l.until && next.has && next.playing !== l.playing) {
          return { ...next, thumb: art, playing: l.playing };
        }
        if (l && next.playing === l.playing) lock.current = null;
        return { ...next, thumb: art };
      });
    });
    const offL = bridge.onLevels?.(setLevels);
    const onLyr = () => setLyr(window.islandLyrics?.() || null);
    const onRec = () => setRecent(window.islandRecent?.() || []);
    window.addEventListener('island:lyrics', onLyr);
    window.addEventListener('island:recent', onRec);
    onLyr();
    onRec();
    // ~8fps: enough that the bar reads as moving, few enough that an idle island is idle
    const t = setInterval(() => setNow(performance.now()), 120);
    return () => {
      off();
      offL?.();
      window.removeEventListener('island:lyrics', onLyr);
      window.removeEventListener('island:recent', onRec);
      clearInterval(t);
    };
  }, []);

  if (!m?.has) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-3">
        <Music size={22} strokeWidth={1.8} />
        <p className="text-[12px]">Nothing is playing</p>
      </div>
    );
  }

  const dur = m.dur || 0;
  const live = Math.min(dur, (m.pos || 0) + (m.playing ? (now - at.current) / 1000 : 0));
  const pos = seek != null ? seek * dur : live;

  const cmd = (c) => {
    if (c === 'toggle') {
      lock.current = { playing: !m.playing, until: Date.now() + HOLD_MS };
      setM((s) => ({ ...s, playing: !s.playing }));
    }
    bridge.mediaCmd(c);
  };

  /* levels.vol is 0..1, and islandSetVolume takes 0..1 -- it is not a percentage at either
   * end. Treating it as one made the bar sit at a hundredth of its real level and turned any
   * drag into "set it to 1", which renderer.js clamps to full. */
  const vol = levels.muted ? 0 : (levels.vol ?? 0);
  const VolIcon = levels.muted || !levels.vol ? VolumeX : levels.vol < 0.5 ? Volume1 : Volume2;

  /* A thumbnail the app published beats a cover guessed from the title: it is this track's
   * own picture, and a lookup can land on the wrong record. */
  const art = m.thumb
    ? `data:${m.thumb.startsWith('iVBOR') ? 'image/png' : 'image/jpeg'};base64,${m.thumb}`
    : cover;

  return (
    <div className="flex h-full w-full select-none gap-3">
      {/* ---- the player ---- */}
      <div className="flex h-full w-[286px] shrink-0 flex-col justify-between overflow-hidden">
        <div className="flex items-center gap-3.5 px-0.5">
          <div className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border-[1px] border-solid border-white/10 bg-neutral-800/50 shadow-lg">
            {art ? (
              <img src={art} alt="" className="h-full w-full object-cover" />
            ) : (
              <Music size={20} strokeWidth={1.6} className="text-white/35" />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <p className="truncate text-[16px] font-semibold leading-tight tracking-tight text-white" dir="auto">{m.title || 'Unknown'}</p>
            <p className="mt-0.5 truncate text-[13px] font-medium leading-tight text-white/55" dir="auto">{m.artist || m.album || appName(m.app)}</p>
          </div>
        </div>

        <div className="mt-1 flex cursor-default flex-col gap-2">
          {/* The elapsed and the remaining sit either side of the bar, on its line. Giving them
              a row of their own costs a line of height, and the only places that height can
              come from are the artwork above and the volume below. */}
          <div className="mb-1.5 flex w-full select-none items-center gap-2.5">
            <span className={`${TIME} text-left`}>{fmt(pos)}</span>
            <div className="min-w-0 flex-1">
              <Slider
                value={dur ? pos / dur : 0}
                onChange={setSeek}
                onCommit={(v) => { if (dur > 0) bridge.mediaCmd(`seek ${(v * dur).toFixed(1)}`); setSeek(null); }}
                bare
                label="Seek"
              />
            </div>
            {/* time left, not total: the question while something is playing is how much is
                left, and the total never changes so it tells you nothing twice */}
            <span className={`${TIME} text-right`}>{dur > 0 ? `-${fmt(dur - pos)}` : fmt(0)}</span>
          </div>

          {/* justify-between, so the five sit across the width instead of bunching at one end */}
          <div className="relative flex items-center justify-between px-1">
            <button
              type="button"
              aria-label="Lyrics"
              aria-pressed={showLyrics}
              onClick={() => setShowLyrics((v) => !v)}
              className={`grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full transition-all ${
                showLyrics ? 'bg-white text-black' : 'text-white/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              {showLyrics ? <Quote size={14} strokeWidth={2.2} fill="currentColor" /> : <ListMusic size={16} strokeWidth={2} />}
            </button>

            <div className="flex items-center gap-1.5">
              <Tr icon={SkipBack} label="Previous" onClick={() => cmd('prev')} />
              <motion.button
                type="button"
                aria-label={m.playing ? 'Pause' : 'Play'}
                onClick={() => cmd('toggle')}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
              >
                {m.playing
                  ? <Pause size={24} fill="currentColor" />
                  : <Play size={24} fill="currentColor" className="ml-0.5" />}
              </motion.button>
              <Tr icon={SkipForward} label="Next" onClick={() => cmd('next')} />
            </div>

            <button
              type="button"
              aria-label="Mini player"
              onClick={() => window.islandMiniPlayer?.()}
              className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-white/75 transition-all hover:bg-white/10 hover:text-white"
            >
              <PictureInPicture2 size={16} strokeWidth={2} />
            </button>
          </div>

          <div className="mt-0.5 flex w-full cursor-default select-none items-center gap-2 px-0.5">
            <VolIcon size={15} strokeWidth={2} className="shrink-0 text-white/45" />
            <div className="min-w-0 flex-1">
              <Slider value={vol} onChange={(v) => bridge.setVolume(v)} bare label="Volume" />
            </div>
          </div>
        </div>
      </div>

      {/* the hairline between the two halves */}
      <div className="mr-3 h-[80%] w-px shrink-0 self-center bg-gradient-to-b from-transparent via-white/15 to-transparent" />

      {/* ---- the panel beside it ---- */}
      <div className="relative flex h-full min-w-0 flex-1 select-none flex-col overflow-hidden">
        {showLyrics
          ? <Lyrics lyr={lyr} pos={live} menu={menu} setMenu={setMenu} />
          : <Source m={m} recent={recent} />}
      </div>
    </div>
  );
}

/* ---- the source app, and what came before ---- */

function Source({ m, recent }) {
  const siteIcon = useSiteIcon(m.site);
  return (
    <>
      <div className="flex shrink-0 items-center justify-between px-1 pb-2">
        <span className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-white/50">
          <Radio size={11} strokeWidth={2.4} /> Music app
        </span>
      </div>

      <div className="mb-2 flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-2 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {/* Gili's tile: the site's own colour at a thirteenth behind its logo, a pixel of
              padding, and the mark left its own shape rather than cropped to the square. */}
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg p-1 shadow-sm"
            style={{ backgroundColor: `${(SITE[m.site] || [])[0] || '#fbbf24'}22` }}
          >
            {siteIcon
              ? <img src={siteIcon} alt={m.site} className="h-full w-full object-contain" />
              : <Radio size={18} className="text-white/80" />}
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate text-[12px] font-semibold text-white">
              {m.site || appName(m.app)}
              <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            </p>
            <p className="truncate text-[10.5px] text-white/45">{m.playing ? 'Playing Audio' : 'Paused'}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => bridge.mediaOpen(m.app)}
          className="flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full border-[1px] border-solid border-white/10 bg-white/[0.06] px-2 text-[10px] font-medium text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white"
        >
          Open <ExternalLink size={10} strokeWidth={2.4} />
        </button>
      </div>

      <div className="flex shrink-0 items-center justify-between px-1 pb-2">
        <span className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-white/50">
          <Clock3 size={11} strokeWidth={2.4} /> Recently played
        </span>
      </div>

      <div className="custom-scrollbar flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden pr-1">
        {recent.length === 0 ? (
          <p className="px-2 py-3 text-[11px] text-white/35">Nothing yet</p>
        ) : recent.map((r) => (
          <div key={r.id} className="relative flex select-none items-center justify-between gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-white/[0.04]">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-s1 text-ink-3">
                {r.art
                  ? <img src={r.art} alt="" className="h-full w-full object-cover" />
                  : <Music size={14} strokeWidth={2} />}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[11.5px] text-white/85" dir="auto">{r.title}</p>
                <p className="truncate text-[10px] text-white/40" dir="auto">{r.artist || appName(r.app)}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---- the words ---- */

function Lyrics({ lyr, pos, menu, setMenu }) {
  const list = useRef(null);
  const state = lyr || { status: 'idle', lines: [], plain: '', providers: [], choice: 'auto' };
  const current = state.synced && state.lines.length ? (window.islandLyricsAt?.(pos) ?? -1) : -1;

  // keep the line being sung in view, but never fight a scroll the user is making
  useEffect(() => {
    const el = list.current?.querySelector('[data-on="1"]');
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [current]);

  const chosen = state.providers?.find((p) => p.id === state.choice);
  const others = (state.providers || []).filter((p) => p.id !== 'auto');

  return (
    <>
      <div className="z-30 flex min-w-0 shrink-0 items-center justify-end gap-1.5 pb-2 pl-1.5 pr-1">
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenu((v) => !v)}
            className="flex h-6 shrink-0 cursor-pointer select-none items-center gap-1 rounded-full border-[1px] border-solid border-white/10 bg-white/[0.06] px-2 text-[10px] font-medium text-white/75 transition-all hover:bg-white/[0.12] hover:text-white"
          >
            <span className="max-w-[96px] truncate">{state.choice === 'auto' ? 'Auto' : 'Library'}: {(chosen?.badge || 'Auto').toUpperCase()}</span>
            <ChevronDown size={11} strokeWidth={2.4} className={`shrink-0 text-white/50 transition-transform duration-200 ${menu ? 'rotate-180' : ''}`} />
          </button>

          {menu && (
            <div className="absolute right-0 top-full z-50 mt-1 flex max-h-[124px] w-40 max-w-[170px] flex-col gap-1 overflow-y-auto rounded-xl border-[1px] border-solid border-white/15 bg-neutral-900/[0.98] p-1 backdrop-blur-2xl">
              {(state.providers || []).map((p) => {
                const on = p.id === state.choice;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => { window.islandLyricsProvider?.(p.id); setMenu(false); }}
                    className={`flex h-[26px] w-full shrink-0 cursor-pointer select-none items-center justify-between gap-1.5 rounded-lg px-2 text-left text-[10.5px] transition-colors ${
                      on ? 'bg-white/[0.12] text-white' : 'text-white/70 hover:bg-white/[0.07]'
                    }`}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      <i className={`h-1.5 w-1.5 shrink-0 rounded-full ${on ? 'bg-emerald-400' : 'bg-transparent'}`} />
                      <span className="truncate font-medium leading-tight">{p.name}</span>
                    </span>
                    {on && <Check size={11} strokeWidth={3} className="shrink-0 text-blue-400" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label="Refresh lyrics"
          onClick={() => window.islandLyricsRefresh?.()}
          className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full border-[1px] border-solid border-white/10 bg-white/[0.06] text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white"
        >
          <RefreshCw size={11} strokeWidth={2.4} className={`transition-transform duration-500 ${state.status === 'loading' ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div ref={list} className="relative z-10 flex-1 touch-pan-y overflow-y-auto overflow-x-hidden px-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {state.status === 'loading' && (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-8 text-white/40">
            <i className="h-5 w-5 animate-spin rounded-full border-2 border-solid border-blue-400/30 border-t-blue-400" />
            <span className="text-xs font-medium tracking-tight">Loading lyrics…</span>
          </div>
        )}

        {state.status === 'found' && state.instrumental && (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 py-8 text-center text-white/50">
            <Music size={16} strokeWidth={2} className="animate-pulse text-blue-400/80" />
            <span className="text-xs font-semibold text-white/80">Instrumental</span>
          </div>
        )}

        {state.status === 'found' && !state.instrumental && state.synced && (
          <div className="flex flex-col space-y-1.5 pb-14 pt-2">
            {state.lines.map((l, i) => (
              <p
                key={`${l.time}-${i}`}
                data-on={i === current ? '1' : '0'}
                dir="auto"
                className={`select-none rounded px-1 py-0.5 text-[12.5px] font-medium leading-relaxed transition-colors ${
                  i === current ? 'text-white' : i < current ? 'text-white/35' : 'text-white/60'
                }`}
              >
                {l.text}
              </p>
            ))}
          </div>
        )}

        {state.status === 'found' && !state.instrumental && !state.synced && (
          <div className="flex flex-col space-y-2 py-4">
            {state.plain.split('\n').map((t, i) => (
              <p key={i} dir="auto" className="text-[12.5px] font-medium leading-relaxed text-white/60 transition-colors hover:text-white/80">{t}</p>
            ))}
          </div>
        )}

        {(state.status === 'none' || state.status === 'idle') && (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-3 py-6 text-center text-white/40">
            <span className="text-xs font-medium text-white/70">Lyrics not found</span>
            {state.title && <span className="max-w-[200px] truncate text-[11px] text-white/35">{state.title}</span>}
            <div className="mt-2 flex max-w-[220px] flex-wrap items-center justify-center gap-1.5">
              <span className="mb-0.5 w-full text-[9.5px] text-white/40">Search in other library:</span>
              {others.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => window.islandLyricsProvider?.(p.id)}
                  className="cursor-pointer select-none rounded-full border-[1px] border-solid border-white/10 bg-white/[0.07] px-2 py-0.5 text-[10px] text-white/80 transition-colors hover:bg-white/[0.14] active:bg-white/[0.2]"
                >
                  {p.badge}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

/* Gili's, class for class: held back at white/60 until hovered, the glyph filled rather than
 * drawn, and the whole button leaning in a tenth on hover and pressing in a tenth on click. */
function Tr({ icon: Icon, label, onClick }) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      onClick={onClick}
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.9 }}
      className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/60 transition-all hover:bg-white/10 hover:text-white"
    >
      <Icon size={20} fill="currentColor" />
    </motion.button>
  );
}
