import { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  BellOff, Bluetooth, Check, ChevronDown, Clipboard, Folder, ListTodo, Lock, LogOut, Moon,
  Power, RotateCcw, Radio, Scissors, Sun, Volume2, VolumeX, Wifi,
} from 'lucide-react';
import bridge from '../lib/nova';
import Tile from '../ui/Tile';
import SquareButton from '../ui/SquareButton';
import Popover from '../ui/Popover';
import Slider from '../ui/Slider';

/* What is on, what is set to a level, and what you can reach for.
 *
 * Ending the session is one chip with a menu rather than a row of buttons. Five always-visible
 * buttons that end the session are five chances to end it by accident, and this panel is one
 * step from the media controls — the hand is already in the neighbourhood. The menu is opaque
 * on purpose: a translucent sheet over a lit slider track cannot be read. */

const RADIOS = [
  { kind: 'wifi', name: 'Wi-Fi', icon: Wifi },
  { kind: 'bluetooth', name: 'Bluetooth', icon: Bluetooth },
  { kind: 'hotspot', name: 'Hotspot', icon: Radio },
];
/* The modes.
 *
 * Three, not Gili's four. Its fourth is a "Gaming Mode" whose own description promises high
 * performance and then opens a Windows settings page; a tile that claims to change how the
 * machine performs and changes nothing is worse than an absent tile, because you stop trusting
 * the three next to it. These three each do something you can check: DND drops the toasts that
 * other apps' notifications raise, and sleep does that and dims the island.
 *
 * What none of them touch is the prayer call. Silencing that is the one thing this app exists
 * to not do, so it is not folded into a general "quiet" switch. */
const MODES = [
  { id: 'normal', name: 'Normal', state: 'All notifications', icon: Check },
  { id: 'dnd', name: 'Do Not Disturb', state: 'No alerts', icon: BellOff },
  { id: 'sleep', name: 'Sleep', state: 'Dim and silent', icon: Moon },
];

const GRAVE = new Set(['signout', 'restart', 'shutdown']);
const POWER = [
  { id: 'lock', label: 'Lock', icon: Lock },
  { id: 'sleep', label: 'Sleep', icon: Moon },
  { id: 'signout', label: 'Sign out', icon: LogOut },
  { id: 'restart', label: 'Restart', icon: RotateCcw },
  { id: 'shutdown', label: 'Shut down', icon: Power },
];

export default function ControlCenter() {
  const [radios, setRadios] = useState(null); // null until asked: no tile before we know
  const [levels, setLevels] = useState(bridge.levels);
  const [mode, setMode] = useState('normal');
  const [menu, setMenu] = useState(null); // 'power' | 'mode' | null — only ever one open
  const [armed, setArmed] = useState(null);
  const [busy, setBusy] = useState(null);
  const box = useRef(null);
  const modeBox = useRef(null);
  const armTimer = useRef(null);

  useEffect(() => {
    let alive = true;
    bridge.radios().then((r) => alive && setRadios(r || {}));
    bridge.features().then((f) => alive && setMode(f?.focusMode || 'normal'));
    const offs = [
      bridge.onLevels(setLevels),
      // the mode can also be changed from the settings window, so this follows rather than owns
      bridge.onFeatures((f) => setMode(f?.focusMode || 'normal')),
    ];
    setLevels(bridge.levels());
    return () => { alive = false; offs.forEach((off) => off()); clearTimeout(armTimer.current); };
  }, []);

  // the menu closes on anything that is not the menu
  useEffect(() => {
    if (!menu) return;
    /* The menus are portaled out to #fd-pop, so they are no longer inside either trigger box.
       Without the third test a pointerdown on a menu item would read as a click outside, close
       the menu, and take the button away before the click itself landed on it. */
    const inside = (e) => box.current?.contains(e.target)
      || modeBox.current?.contains(e.target)
      || e.target?.closest?.('#fd-pop');
    const away = (e) => { if (!inside(e)) { setMenu(null); setArmed(null); } };
    const esc = (e) => { if (e.key === 'Escape') { setMenu(null); setArmed(null); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [menu]);

  /* Show the new position at once and ask the machine after. A radio takes a moment to come up,
     and a switch that sits still until it does reads as a switch that did not work — so it moves
     now, and the answer that comes back is what it settles on. */
  const toggle = async (kind) => {
    const next = !radios?.[kind];
    setRadios((r) => ({ ...r, [kind]: next }));
    /* Bringing a soft AP up is seconds, not milliseconds, and in that gap the optimistic tile
       above is the only thing telling the user anything. So the hotspot — and only the hotspot —
       says what it is doing while it does it. */
    if (kind === 'hotspot') setBusy(kind);
    await bridge.setRadio(kind, next);
    const fresh = await bridge.radios();
    setRadios(fresh || {});
    setBusy(null);
  };

  /* Two clicks for anything that closes your windows, and the first one says so in place —
     a confirmation that appears somewhere else is one you dismiss without reading. */
  const pick = (id) => {
    setMenu(null);
    setMode(id); // moves now; the feature event confirms it
    bridge.setFeatures({ focusMode: id });
  };

  const fire = (id) => {
    if (GRAVE.has(id) && armed !== id) {
      setArmed(id);
      clearTimeout(armTimer.current);
      armTimer.current = setTimeout(() => setArmed(null), 4000);
      return;
    }
    clearTimeout(armTimer.current);
    setArmed(null);
    setMenu(null);
    bridge.power(id);
  };

  // only the radios this machine actually has (see bridge.radios)
  const tiles = RADIOS.filter((r) => radios && r.kind in radios);
  const current = MODES.find((m) => m.id === mode) || MODES[0];

  return (
    <div className="flex h-full w-full flex-col gap-1.5">
      <div className="grid grid-cols-[1fr_auto] gap-1.5">
        {/* Two columns, filled in a fixed order: the switches first, the mode last. The mode
            keeps its place whether or not this machine has a hotspot, so the tile you reach for
            is in the same corner on a laptop and on a desktop. */}
        <div className="grid grid-cols-2 gap-1.5">
          {tiles.map((r) => (
            <Tile
              key={r.kind}
              icon={r.icon}
              name={r.name}
              state={busy === r.kind ? (radios[r.kind] ? 'Starting…' : 'Stopping…') : radios[r.kind] ? 'On' : 'Off'}
              on={!!radios[r.kind]}
              onClick={() => toggle(r.kind)}
            />
          ))}
          <div className="relative" ref={modeBox}>
            <Tile
              icon={current.icon}
              name="Mode"
              state={current.name}
              on={mode !== 'normal'}
              opens
              onClick={(e) => { e.stopPropagation(); setMenu((m) => (m === 'mode' ? null : 'mode')); }}
            />
            <AnimatePresence>
              {menu === 'mode' && (
                <Popover anchor={modeBox} align="start" width={200}>
                  {MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={mode === m.id}
                      onClick={(e) => { e.stopPropagation(); pick(m.id); }}
                      className={[
                        'flex h-[30px] items-center gap-2 rounded-[9px] px-2.5 text-start text-[12px] font-medium transition-colors',
                        mode === m.id ? 'bg-accent/20 text-white' : 'text-ink-2 hover:bg-white/10 hover:text-white',
                      ].join(' ')}
                    >
                      <m.icon size={14} strokeWidth={2} className={mode === m.id ? 'text-accent' : ''} />
                      {m.name}
                      <span className="ms-auto truncate text-[10.5px] text-ink-3">{m.state}</span>
                    </button>
                  ))}
                </Popover>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-4 gap-1.5">
            <SquareButton icon={Scissors} label="Screenshot" />
            <SquareButton icon={Clipboard} label="Clipboard" />
            <SquareButton icon={ListTodo} label="Tasks" />
            <SquareButton icon={Folder} label="Files" />
          </div>
          <div className="relative" ref={box}>
            <button
              type="button"
              aria-expanded={menu === 'power'}
              aria-haspopup="menu"
              onClick={(e) => { e.stopPropagation(); setMenu((m) => (m === 'power' ? null : 'power')); setArmed(null); }}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-ctl bg-bad/15 px-4 text-[12.5px] font-semibold text-bad transition-colors hover:bg-bad/25"
            >
              <Power size={15} strokeWidth={2.2} />
              Power
              <ChevronDown size={13} strokeWidth={2.5} className={`transition-transform ${menu === 'power' ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
              {menu === 'power' && (
                <Popover anchor={box} align="end" width={246}>
                  <div className="grid grid-cols-2 gap-1">
                    {POWER.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        role="menuitem"
                        onClick={(e) => { e.stopPropagation(); fire(p.id); }}
                        className={[
                          'flex h-[29px] items-center gap-2 whitespace-nowrap rounded-[9px] px-2.5 text-start text-[12px] font-medium transition-colors',
                          armed === p.id ? 'bg-bad text-white' : 'text-ink-2 hover:bg-white/10 hover:text-white',
                        ].join(' ')}
                      >
                        <p.icon size={14} strokeWidth={2} />
                        {armed === p.id ? 'Sure?' : p.label}
                      </button>
                    ))}
                  </div>
                </Popover>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        {/* no brightness row at all on a machine that has none — a slider that moves and
            changes nothing is worse than no slider */}
        {levels.hasBright && (
          <Slider icon={Sun} label="Brightness" value={levels.bright / 100} onChange={(v) => bridge.setBrightness(v)} />
        )}
        <Slider
          icon={levels.muted || levels.vol === 0 ? VolumeX : Volume2}
          label="Volume"
          value={levels.muted ? 0 : levels.vol}
          onChange={(v) => bridge.setVolume(v)}
          format={(v) => (levels.muted ? 'Muted' : `${Math.round(v * 100)}%`)}
        />
      </div>
    </div>
  );
}
