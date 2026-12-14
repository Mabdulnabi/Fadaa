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
import { useEffect, useState } from 'react';
import { FileDown, Link2, Link2Off, Clipboard, Upload, QrCode } from 'lucide-react';

import bridge from '../lib/nova';
import ReceiveFromPhone from '../ui/ReceiveFromPhone';

const bytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const clock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });

export default function Link() {
  const [s, setS] = useState({});
  /* "Receive from Phone" takes the whole tab while it is open, because what it shows is a code
     to be read across a room and a square to be pointed at — both of which want the room this
     panel has, and neither of which is worth half of it. */
  const [receiving, setReceiving] = useState(false);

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

      {/* what came the other way */}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
        {!last && (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-5 text-center">
            <p className="text-[12px] text-ink-2">{paired.length ? 'Nothing has arrived yet' : 'No paired devices yet'}</p>
            <button
              type="button"
              onClick={() => bridge.link.open()}
              className="mt-1.5 rounded-ctl bg-s1 px-3 py-1 text-[11px] font-semibold text-ink-2 transition-colors hover:bg-s1-hi hover:text-white"
            >
              {paired.length ? 'Link another device' : 'Link a phone'}
            </button>
          </div>
        )}

        {last && (
          <button
            type="button"
            onClick={() => (last.path ? bridge.link.reveal(last.path) : bridge.link.open())}
            className="flex items-start gap-2 rounded-ctl bg-s1 px-2.5 py-2 text-start transition-colors hover:bg-s1-hi"
          >
            <span className="mt-px grid h-6 w-6 shrink-0 place-items-center rounded-ctl bg-s2 text-ink-3">
              {last.kind === 'file' ? <FileDown size={12} strokeWidth={2.2} /> : <Clipboard size={12} strokeWidth={2.2} />}
            </span>
            <span className="min-w-0 flex-1">
              <b dir="auto" className="block break-words text-[11.5px] font-normal leading-relaxed text-ink line-clamp-3">{last.text}</b>
              <small className="block text-[10px] text-ink-3">
                {last.kind === 'file' ? bytes(last.bytes || 0) : 'What you copy here goes to your devices, and back'}
                {last.at ? ` · ${clock(last.at)}` : ''}
              </small>
            </span>
          </button>
        )}
      </div>

      <p className="shrink-0 px-0.5 text-[9.5px] text-ink-3">Only on your Wi-Fi, encrypted, no account</p>
    </div>
  );
}
