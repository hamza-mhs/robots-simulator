// Code tab: a real editor (CodeMirror 6) for the sketch, the project's other files beside it, downloads,
// the serial monitor, and "how the code talks to this part" for whatever is selected on the bench.
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { McuView as Mcu } from '../engine/mcu';
import type { Part } from '../engine/parts';
import { projectFiles } from '../code/files';
import { codeFor, partPins, sayCall } from '../code/pinmap';
import { partLabel } from '../bench3d/labels';

const CodeEditor = lazy(() => import('../code/CodeEditor'));

const download = (name: string, text: string, type = 'text/plain') => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
async function downloadZip(title: string, files: Record<string, string>) {
  const { default: JSZip } = await import('jszip');
  const z = new JSZip(); const dir = z.folder(title.replace(/[^\w-]+/g, '-').toLowerCase() || 'project')!;
  for (const [n, t] of Object.entries(files)) dir.file(n, t);
  const blob = await z.generateAsync({ type: 'blob' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = dir.name.replace(/\/$/, '') + '.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export default function CodePanel({ code, setCode, mcu, onUpload, onResetBoard, dirty, parts = [], selected = null, title = 'project' }: {
  code: string; setCode: (c: string) => void; mcu: Mcu; onUpload: () => void; onResetBoard: () => void; dirty: boolean;
  parts?: Part[]; selected?: Part | null; title?: string;
}) {
  const ser = useRef<HTMLPreElement>(null);
  const [follow, setFollow] = useState(true);
  const [file, setFile] = useState('sketch.ino');
  useEffect(() => { if (follow && ser.current) ser.current.scrollTop = ser.current.scrollHeight; });
  const files = useMemo(() => projectFiles(title, code, parts), [title, code, parts]);
  const link = useMemo(() => { if (!selected) return null; const pins = partPins(selected, parts); return codeFor(pins, code); }, [selected, parts, code]);
  const status = mcu.error ? 'error' : !mcu.loaded ? 'idle' : dirty ? 'dirty' : 'running';
  const isSketch = file === 'sketch.ino';
  return (
    <div className="code-ws">
      <nav className="code-files" aria-label="Project files">
        <span className="eyebrow">Files</span>
        {Object.keys(files).map(f => <button key={f} className={file === f ? 'on' : ''} aria-current={file === f} onClick={() => setFile(f)}><span className="cf-ico" aria-hidden>{f.endsWith('.ino') ? '{ }' : f.endsWith('.md') ? 'M' : '≡'}</span>{f}</button>)}
        <div className="code-dl">
          <button className="ghost small" onClick={() => download(file, files[file], file.endsWith('.csv') ? 'text/csv' : 'text/plain')}>Download {file}</button>
          <button className="ghost small" onClick={() => void downloadZip(title, files)}>Download project (.zip)</button>
        </div>
      </nav>
      <div className="code-main">
        <div className="code-head">
          <span className="code-title">{file}</span>
          {isSketch && <span className={'code-status ' + status}>{status === 'error' ? 'stopped: error' : status === 'idle' ? 'not uploaded' : status === 'dirty' ? 'edited: upload to apply' : `running · loop() ×${mcu.loopCount}`}</span>}
          {isSketch && <div className="code-actions">
            <button className="ghost small" onClick={onResetBoard} title="Press the Uno's reset button">Reset board</button>
            <button className="primary small" onClick={onUpload} title="Ctrl/⌘ + Enter">Upload</button>
          </div>}
        </div>
        {isSketch && selected && link && (
          <div className="code-link" role="status">
            <b>How the code drives the {partLabel(selected)}</b>
            {!link.pins.length ? <span className="muted"> · It isn't wired to an Arduino pin{selected.kind === 'resistor' ? ' (a resistor in series passes the signal along; select the part it feeds)' : ''}.</span>
              : !link.lines.length ? <span className="muted"> · It's on {link.pins.join(', ')}, but no line of the sketch uses {link.pins.length > 1 ? 'those pins' : 'that pin'} yet.</span>
              : <>
                  <span className="muted"> · wired to {link.pins.join(', ')}{link.names.length ? ` (called ${link.names.join(', ')} in the code)` : ''}</span>
                  <ul>{link.uses.slice(0, 5).map((u, i) => <li key={i}><code>line {u.line}</code> <code>{u.call}()</code> {sayCall(u.call)}</li>)}</ul>
                </>}
          </div>
        )}
        <div className="code-edit-cm">
          <Suspense fallback={<pre className="codeblock">{files[file]}</pre>}>
            <CodeEditor key={file} value={files[file]} onChange={isSketch ? setCode : undefined} readOnly={!isSketch} onRun={onUpload}
              partLines={isSketch ? link?.lines ?? [] : []} errorLine={isSketch ? mcu.error?.line ?? null : null} label={file} />
          </Suspense>
        </div>
        {isSketch && mcu.error && <div className="code-err"><b>{mcu.error.line ? `Line ${mcu.error.line}: ` : ''}</b>{mcu.error.msg}</div>}
        {isSketch && <>
          <div className="serial-head">
            <span>Serial monitor · 9600 baud</span>
            <label className="chk"><input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)} /> autoscroll</label>
          </div>
          <pre ref={ser} className="serial">{mcu.serial.length ? mcu.serial.slice(-80).join('\n') : 'Serial.println() output appears here.'}</pre>
        </>}
      </div>
    </div>
  );
}
