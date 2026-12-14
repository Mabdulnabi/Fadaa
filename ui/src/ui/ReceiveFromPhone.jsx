/* Receive from Phone.
 *
 * The other half of فضاء Link pairs two copies of this app, which is right for two machines that
 * both have it and wrong for the device this is actually for. A phone will not install anything
 * and will not read a six-digit code, so it is given the two things a phone is good at: an
 * address, and a camera pointed at a square.
 *
 * Nothing here floats or searches. The address is this PC's own on the Wi-Fi it is on, with a
 * port that never changes and a seven-digit token that does — printed where it can be read and
 * typed, with the same string as a QR beside it, because half the time the camera is quicker and
 * half the time it is in the way.
 *
 * The chip is the security model, said out loud: receive mode is open, and it closes at 0:00.
 * Everything else about this feature follows from a person having switched it on a moment ago
 * and being able to see how long that lasts.
 *
 * The same panel serves فضاء Link and the File Shelf; what changes is only where what arrives
 * ends up, which is the one thing the two tabs disagree about.
 */
import { useEffect, useState } from 'react';
import { ChevronLeft, Copy, Check, QrCode, Clipboard, Upload } from 'lucide-react';

import bridge from '../lib/nova';

/** The QR as the app sent it: rows of [start, length] runs of dark modules. */
function Qr({ qr }) {
  if (!qr || !qr.w) {
    return (
      <div className="flex aspect-square h-full shrink-0 items-center justify-center rounded-ctl bg-s1">
        <QrCode size={22} strokeWidth={1.6} className="text-ink-3" />
      </div>
    );
  }
  const q = 2; // the quiet zone a scanner needs, in modules
  const n = qr.w + q * 2;
  return (
    <svg
      viewBox={`0 0 ${n} ${n}`}
      className="aspect-square h-full max-h-full w-auto shrink-0 self-start rounded-ctl bg-white"
      shapeRendering="crispEdges"
      stroke="none"
      role="img"
      aria-label="QR code"
    >
      <rect width={n} height={n} fill="#fff" stroke="none" />
      {qr.rows.map((runs, y) =>
        runs.map(([x, w], i) => <rect key={`${y}-${i}`} x={x + q} y={y + q} width={w} height={1} fill="#07080c" stroke="none" />),
      )}
    </svg>
  );
}

const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

export default function ReceiveFromPhone({ into, onBack }) {
  const [s, setS] = useState({});
  const [copied, setCopied] = useState(false);
  // which of the open addresses the field is showing
  const [pick, setPick] = useState(0);
  // Downloads or the File Shelf; the tab that opened this only sets where it starts
  const [where, setWhere] = useState(into);

  useEffect(() => {
    const read = () => Promise.resolve(bridge.receive.state()).then((v) => setS(v || {}));
    read();
    const off = bridge.onReceive((v) => setS(v || {}));
    return () => off?.();
  }, []);

  // Switching it on is the point of opening this panel, so it is not a second click. After that
  // the person asks for each further window themselves: a port that reopened on its own would be
  // a port nobody decided to open.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (s.on === false && !s.error && !asked) {
      setAsked(true);
      bridge.receive.start(into);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.on, asked]);
  const again = () => {
    setAsked(true);
    bridge.receive.start(into);
  };
  const over = asked && s.on === false;

  const done = () => {
    bridge.receive.stop();
    onBack?.();
  };

  /* The port is open on every private address this PC holds, not just the one in the QR: a PC
     with a VPN, a tether or Docker has addresses the phone cannot reach sitting right next to the
     one it can. Rather than print a column of them into a panel that has no room for one, the
     address field is a dial -- tap it for the next one. The QR keeps naming the likeliest. */
  const addrs = s.addrs?.length ? s.addrs : s.url ? [{ url: s.url }] : [];
  const shown = addrs.length ? addrs[pick % addrs.length] : null;
  const next = () => addrs.length > 1 && setPick((p) => (p + 1) % addrs.length);

  const copy = () => {
    bridge.copyText(shown?.url || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  if (s.error === 'no-wifi') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1.5 px-8 text-center">
        <p className="text-[12px] text-ink-2">This PC isn&apos;t on a Wi-Fi network</p>
        <p className="text-[10.5px] leading-relaxed text-ink-3">
          Receive mode needs a local network for your phone to reach this PC on.
        </p>
        <button type="button" onClick={onBack} className="mt-1.5 rounded-ctl bg-s1 px-3 py-1 text-[11px] font-semibold text-ink-2 hover:bg-s1-hi hover:text-white">
          Back
        </button>
      </div>
    );
  }

  /* The reference panel is nearly twice this one's height, so the same parts are laid side by
     side instead of stacked: the square takes the whole height it can get, because a code too
     small to scan is the one part of this screen that cannot be made to do its job twice. */
  return (
    <div className="flex h-full min-h-0 items-stretch gap-3 overflow-hidden">
      <Qr qr={s.qr} />

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 overflow-hidden">
        {/* back · title · how long is left */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full bg-s1 text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
          >
            <ChevronLeft size={13} strokeWidth={2.4} />
          </button>
          <b className="truncate text-[12.5px] font-semibold text-ink">Receive from Phone</b>
          <span className="ms-auto shrink-0 whitespace-nowrap rounded-full bg-s1 px-2 py-0.5 text-[9.5px] text-ink-3">
            {over ? (
              'Receive mode ended'
            ) : (
              <>
                Receive mode active <span className="text-ink-2">· Expires {mmss(s.left || 0)}</span>
              </>
            )}
          </span>
        </div>

        {/* what to do with the square */}
        <ol className="flex shrink-0 flex-col gap-0.5">
          {[
            `Connect your phone to the same Wi-Fi as ${s.device || 'this PC'}`,
            'Scan QR code, then choose photos or files',
            into === 'shelf' ? 'Tap Send. Files will directly enter shelf' : 'Tap Send. Files land on this PC',
          ].map((step, i) => (
            <li key={step} className="flex items-start gap-2">
              <span className="mt-px grid h-[14px] w-[14px] shrink-0 place-items-center rounded-full bg-s2 text-[9px] font-semibold text-ink-3">
                {i + 1}
              </span>
              <span className="text-[10.5px] leading-snug text-ink">{step}</span>
            </li>
          ))}
        </ol>

        {/* ...or type it in by hand */}
        <div className="flex shrink-0 items-center gap-1 rounded-ctl bg-s1 py-0.5 pe-0.5 ps-2.5">
          <button
            type="button"
            onClick={next}
            title={addrs.length > 1 ? 'Another address on this PC' : undefined}
            className={`flex min-w-0 flex-1 items-baseline gap-1.5 truncate text-start ${addrs.length > 1 ? 'cursor-pointer' : 'cursor-default'}`}
          >
            <code className="min-w-0 truncate font-mono text-[10.5px] tracking-[0.01em] text-ink-2">{shown?.url || '…'}</code>
            {shown?.via && addrs.length > 1 ? (
              <span className="shrink-0 whitespace-nowrap text-[9px] text-ink-3">{shown.via}</span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={copy}
            className="flex h-[21px] shrink-0 items-center gap-1 rounded-ctl bg-s2 px-2 text-[10px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
          >
            {copied ? <Check size={10} strokeWidth={2.6} /> : <Copy size={10} strokeWidth={2.4} />} Copy
          </button>
          <button
            type="button"
            onClick={over ? again : done}
            className="h-[21px] shrink-0 rounded-ctl bg-s2 px-2 text-[10px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
          >
            {over ? 'Start again' : 'Done'}
          </button>
        </div>

        {/* Where what arrives lands. The two tabs used to settle this between them, which made
            it a thing about which tab was open rather than a thing about where the file should
            go. It changes nothing about the open port: only where the next file is written. */}
        <div className="flex shrink-0 items-center gap-1 rounded-ctl bg-s1 p-0.5">
          {[['folder', 'Downloads'], ['shelf', 'File Shelf']].map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={where === v}
              onClick={() => {
                setWhere(v);
                bridge.receive.into(v);
              }}
              className={`h-[20px] flex-1 rounded-ctl text-[10px] font-semibold transition-colors ${
                where === v ? 'bg-s1-hi text-white' : 'text-ink-3 hover:text-ink-2'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* The way back. The QR only ever went one way -- the phone pushed, this PC received --
            so a file on the laptop and a phone in the hand had nothing between them. These put
            things down on the same page the phone already has open; the phone takes what it
            wants, and nothing is pushed at it. */}
        <div className="flex shrink-0 gap-1">
          <button
            type="button"
            onClick={() => bridge.receive.offerClip()}
            className="flex h-[22px] flex-1 items-center justify-center gap-1 rounded-ctl bg-s1 text-[10px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
          >
            <Clipboard size={10} strokeWidth={2.4} /> Put my clipboard on the page
          </button>
          <button
            type="button"
            onClick={() => bridge.receive.offerFiles()}
            className="flex h-[22px] flex-1 items-center justify-center gap-1 rounded-ctl bg-s1 text-[10px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
          >
            <Upload size={10} strokeWidth={2.4} /> Put files on the page
          </button>
        </div>

        <p className="shrink-0 truncate px-0.5 text-[9.5px] text-ink-3">
          {s.out?.length
            ? `${s.out.length} waiting on the phone to take`
            : s.got?.length
            ? `${s.got.length} arrived · ${s.got[0].name}`
            : addrs.length > 1
              ? `${addrs.length} addresses on this PC — tap to switch if one doesn't open.`
              : 'Can send multiple times while active.'}
        </p>
      </div>
    </div>
  );
}
