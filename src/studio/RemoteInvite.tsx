import { useEffect, useState } from 'react';
import qrcode from 'qrcode-generator';
import { onRemote, remoteAvailable } from './remote';

const qrSvg = (text: string) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); };

/** Toolbar button + popover: QR code / address for the phone remote, and whether a phone is connected. */
export function RemoteInvite() {
  const [open, setOpen] = useState(false);
  const [lan, setLan] = useState<{ ips: string[]; port: number; exposed: boolean } | null>(null);
  const [phoneAt, setPhoneAt] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => onRemote(m => { if (m.from === 'phone') setPhoneAt(performance.now()); }), []);
  useEffect(() => { const id = window.setInterval(() => tick(t => t + 1), 1000); return () => window.clearInterval(id); }, []);
  useEffect(() => { if (open && remoteAvailable() && !lan) fetch('/__cl/lan').then(r => r.json()).then(setLan).catch(() => setLan({ ips: [], port: 5173, exposed: false })); }, [open, lan]);
  const live = performance.now() - phoneAt < 2500;
  const url = lan && lan.ips[0] ? `http://${lan.ips[0]}:${lan.port}/#/remote` : '';
  return (
    <span className="ri">
      <button className={live ? 'on' : ''} aria-expanded={open} onClick={() => setOpen(!open)} title="Drive this robot from your phone">{live ? 'Phone connected' : 'Phone remote'}</button>
      {open && <div className="ri-pop" role="dialog" aria-label="Phone remote">
        {!remoteAvailable() ? <p>The phone remote needs the dev server. In the app folder run <code>npm run remote</code>, open the robot there, then press this again.</p>
          : !lan ? <p>Finding this PC on your network…</p>
          : !lan.exposed || !url ? <p>Your phone can't reach this PC yet. Stop the dev server and start it with <code>npm run remote</code> (it shares the app on your Wi-Fi).</p>
          : <>
            <div className="ri-qr" dangerouslySetInnerHTML={{ __html: qrSvg(url) }} />
            <p>Scan with the iPhone camera (same Wi-Fi), or open:<br /><code>{url}</code></p>
            <p className="muted">Tip: in Safari, Share → Add to Home Screen makes it open full-screen like an app. Keep this robot in Run mode.</p>
            {lan.ips.length > 1 && <p className="muted">Other addresses: {lan.ips.slice(1).map(ip => <code key={ip}>{ip}</code>)}</p>}
          </>}
        <p className={live ? 'ri-st live' : 'ri-st'}>{live ? 'Phone connected: the joystick now drives the robot' : 'No phone connected'}</p>
      </div>}
    </span>
  );
}
