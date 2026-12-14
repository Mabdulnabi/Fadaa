/* فضاء Link, on the island.
 *
 * Reading and two buttons, and deliberately no more. The island is a notch: its window is created
 * WS_EX_NOACTIVATE so that touching it never takes the keyboard away from whatever the person is
 * working in. A pairing code has to be read off two screens and confirmed, and a device list has
 * to be worked through — none of that can be done somewhere you cannot type, so it is the window
 * that does it, and this tab answers the two questions you actually have mid-task: is my phone
 * there, and what just arrived.
 *
 * "Send what I copied" never reads the clipboard here. The panel asks the app, and the app takes
 * the clipboard and puts it on the wire — a page that could read what you copied, whenever it
 * liked, would be a different and much larger thing.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  Link2, Link2Off, Clipboard, Upload, QrCode, X, ExternalLink, FolderOpen, NotebookPen,
  File, FileImage, FileAudio, FileVideo, FileArchive, FileText, FileX2, Quote,
} from 'lucide-react';

import bridge from '../lib/nova';
import ReceiveFromPhone from '../ui/ReceiveFromPhone';

const bytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const clock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });

/* One verb under a tile. Glyph only -- the tile is already narrow and the word is in the
   tooltip, which is where a verb belongs when the thing it acts on is right above it. */
function Tap({ title, onClick, danger, children }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`grid h-5 w-5 place-items-center rounded-[6px] text-ink-3 transition-colors hover:text-white ${danger ? 'hover:bg-bad' : 'hover:bg-s1-hi'}`}
    >
      {children}
    </button>
  );
}

const BY_EXT = [
  [/\.(png|jpe?g|gif|webp|bmp|heic|svg)$/i, FileImage],
  [/\.(mp3|wav|m4a|flac|ogg|opus)$/i, FileAudio],
  [/\.(mp4|mov|mkv|avi|webm)$/i, FileVideo],
  [/\.(zip|rar|7z|tar|gz)$/i, FileArchive],
  [/\.pdf$/i, FileText],
];
const iconFor = (name) => (BY_EXT.find(([re]) => re.test(name || '')) || [, File])[1];

/* One thing, with the verbs for that thing under it. Both directions use this: what arrived is
   a thing to open, and what is waiting for the phone is a thing to take back -- the same shape,
   because they are the same kind of object and only the verbs differ. */
function Tile({ it, out, onForget }) {
  const gone = !out && it.kind === 'file' && it.here === false;
  const Ico = gone ? FileX2 : it.kind === 'file' ? iconFor(it.name) : Quote;
  return (
    <div className={`flex flex-col items-center gap-1 rounded-ctl p-2 ${out ? 'bg-on/10' : 'bg-s1'} ${gone ? 'opacity-50' : ''}`}>
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-ctl ${out ? 'bg-on/20 text-on' : 'bg-s2 text-ink-2'}`}>
        <Ico size={15} strokeWidth={1.9} />
      </span>
      <b dir="auto" className="w-full break-words text-center text-[10px] font-semibold leading-tight text-ink line-clamp-2">
        {(it.name || '').split('\n')[0]}
      </b>
      <small dir={gone ? 'auto' : 'ltr'} className="text-[9px] text-ink-3">
        {gone ? 'Not there any more' : it.kind === 'file' ? bytes(it.bytes || 0) : out ? 'Text' : clock(it.at)}
      </small>
      <div className="flex w-full justify-center gap-0.5 border-t border-white/5 pt-1">
        {out ? (
          <Tap title="Take it back" danger onClick={onForget}><X size={11} strokeWidth={2.2} /></Tap>
        ) : (
          <>
            {it.kind === 'file' ? (
              gone ? null : (
                <>
                  <Tap title="Open" onClick={() => bridge.receive.open(it.path)}><ExternalLink size={11} strokeWidth={2.2} /></Tap>
                  <Tap title="Folder" onClick={() => bridge.receive.reveal(it.path)}><FolderOpen size={11} strokeWidth={2.2} /></Tap>
                </>
              )
            ) : (
              <>
                <Tap title="Copy" onClick={() => bridge.copyText(it.text || it.name || '')}><Clipboard size={11} strokeWidth={2.2} /></Tap>
                <Tap title="Note" onClick={() => bridge.receive.toNote(it.text || it.name || '')}><NotebookPen size={11} strokeWidth={2.2} /></Tap>
              </>
            )}
            <Tap title="Remove" danger onClick={onForget}><X size={11} strokeWidth={2.2} /></Tap>
          </>
        )}
      </div>
    </div>
  );
}

export default function Link() {
  const [s, setS] = useState({});
  /* "Receive from Phone" takes the whole tab while it is open, because what it shows is a code
     to be read across a room and a square to be pointed at — both of which want the room this
     panel has, and neither of which is worth half of it. */
  const [receiving, setReceiving] = useState(false);

  /* What arrived, which outlives the session that received it and so is asked for separately
     from the device state above. */
  const [got, setGot] = useState([]);
  const readInbox = useCallback(
    () => Promise.resolve(bridge.receive.inbox()).then((r) => setGot(Array.isArray(r?.items) ? r.items : [])),
    [],
  );
  const [out, setOut] = useState([]);
  useEffect(() => {
    readInbox();
    const pull = (v) => setOut(Array.isArray(v?.out) ? v.out : []);
    Promise.resolve(bridge.receive.state()).then(pull);
    const off = bridge.onReceive((v) => {
      pull(v);
      readInbox();
    });
    return () => off?.();
  }, [readInbox]);

  useEffect(() => {
    const read = () => Promise.resolve(bridge.link.state()).then((v) => setS(v || {}));
    read();
    const off = bridge.onLink((v) => setS(v || {}));
    const on = () => document.visibilityState === 'visible' && read();
    document.addEventListener('visibilitychange', on);
    return () => { document.removeEventListener('visibilitychange', on); off?.(); };
  }, []);

  const paired = s.paired || [];
  const device = paired.find((d) => d.live) || paired[0];
  const live = !!device?.live;
  const last = s.last;

  if (receiving) return <ReceiveFromPhone into="folder" onBack={() => setReceiving(false)} />;

  return (
    <div className="flex h-full flex-col gap-2">
      {/* the device, and whether it is actually there */}
      <button
        type="button"
        onClick={() => (device && !live && device.online ? bridge.link.connect(device.id) : bridge.link.open())}
        className="flex shrink-0 items-center gap-2.5 rounded-ctl bg-s1 px-2.5 py-2 text-start transition-colors hover:bg-s1-hi"
      >
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-ctl ${live ? 'bg-good/15 text-good' : 'bg-s2 text-ink-3'}`}>
          {live ? <Link2 size={14} strokeWidth={2.2} /> : <Link2Off size={14} strokeWidth={2.2} />}
        </span>
        <span className="min-w-0 flex-1">
          <b dir="auto" className="block truncate text-[12px] font-semibold text-ink">
            {device ? device.name : 'No device linked yet.'}
          </b>
          <small className="block truncate text-[10.5px] text-ink-3">
            {!device
              ? 'Turn it on to link your phone: what you copy and your files go both ways.'
              : live
                ? 'Only on your Wi-Fi, encrypted, no account'
                : s.status === 'connecting'
                  ? 'Connecting…'
                  : device.online
                    ? 'Click to connect'
                    : 'Not connected'}
          </small>
        </span>
      </button>

      {/* the phone, which will never run this app and is not asked to */}
      <button
        type="button"
        onClick={() => setReceiving(true)}
        className="flex shrink-0 items-center gap-2.5 rounded-ctl bg-s1 px-2.5 py-2 text-start transition-colors hover:bg-s1-hi"
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-ctl bg-s2 text-ink-2">
          <QrCode size={14} strokeWidth={2.2} />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block text-[12px] font-semibold text-ink">Receive from Phone</b>
          <small className="block truncate text-[10.5px] text-ink-3">
            A code to scan, or an address to type, on this Wi-Fi
          </small>
        </span>
      </button>

      {/* the two things worth doing without leaving what you are in */}
      <div className="flex shrink-0 gap-1.5">
        <button
          type="button"
          disabled={!live}
          onClick={() => bridge.link.sendClip()}
          className="flex h-[30px] flex-1 items-center justify-center gap-1.5 rounded-ctl bg-s1 text-[11.5px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white disabled:opacity-40 disabled:hover:bg-s1"
        >
          <Clipboard size={12} strokeWidth={2.4} /> Send what I copied
        </button>
        <button
          type="button"
          disabled={!live}
          onClick={() => bridge.link.sendFiles()}
          className="flex h-[30px] flex-1 items-center justify-center gap-1.5 rounded-ctl bg-s1 text-[11.5px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white disabled:opacity-40 disabled:hover:bg-s1"
        >
          <Upload size={12} strokeWidth={2.4} /> Send files
        </button>
      </div>

      {/* Both directions, as one set of tiles. What is waiting for the phone sits above what
          arrived, because it is the thing still in flight -- and it is the half that used to be
          invisible: a file put on the page looked exactly like nothing happening. */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {out.length === 0 && got.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-5 text-center">
            <p className="text-[12px] text-ink-2">Nothing has arrived yet</p>
            <button
              type="button"
              onClick={() => setReceiving(true)}
              className="mt-1.5 rounded-ctl bg-s1 px-3 py-1 text-[11px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
            >
              Receive from Phone
            </button>
          </div>
        ) : (
          <>
            {out.length > 0 && (
              <>
                <p className="mb-1 px-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-ink-3">
                  Waiting for your phone
                </p>
                <div className="mb-2 grid grid-cols-3 gap-1.5">
                  {out.map((it) => (
                    <Tile key={it.id} it={it} out onForget={() => bridge.receive.unoffer(it.id)} />
                  ))}
                </div>
              </>
            )}
            {got.length > 0 && (
              <>
                {out.length > 0 && (
                  <p className="mb-1 px-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-ink-3">What arrived</p>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  {got.map((it) => (
                    <Tile key={it.id} it={it} onForget={() => bridge.receive.forget(it.id).then(readInbox)} />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>

      <p className="shrink-0 px-0.5 text-[9.5px] text-ink-3">Only on your Wi-Fi, encrypted, no account</p>
    </div>
  );
}
