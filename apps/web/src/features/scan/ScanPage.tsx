import { isPublicId } from '@nitw/shared';
import { useNavigate } from '@tanstack/react-router';
import { Camera, ImageUp, QrCode, Search, Square } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../lib/api-client';
import { ApiError, toApiError, userMessage } from '../../lib/errors';
import '../../styles/issue.css';
import '../../styles/scan.css';
import { IssueNotFound } from '../issue/IssueNotFound';
import { decodeFile } from './decode';
import { scanTarget } from './target';
import { useCamera } from './useCamera';

const CAMERA_HINT = {
  idle: null,
  starting: 'Starting the camera…',
  scanning: 'Point the camera at the QR tag.',
  denied: 'Camera access is blocked. Use a photo of the tag or type the ID below.',
  unavailable: 'No camera is available here. Use a photo of the tag or type the ID below.',
} as const;

/** FR-10: camera scan, QR from a gallery photo, or a typed ID. */
export function ScanPage() {
  const navigate = useNavigate();
  const [manual, setManual] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Typed or scanned IDs are checked first, so an unknown one shows the not-found card in place. */
  async function open(text: string) {
    setMessage(null);
    setMissing(null);
    const target = scanTarget(text);
    if (!target) return setMessage('That is not an NITW Civic issue or location tag.');
    if (target.kind === 'report') return void navigate({ to: '/report', search: target.search });
    setBusy(true);
    try {
      const res = await api.api.issues[':publicId'].$get({ param: { publicId: target.publicId } });
      if (!res.ok) throw await toApiError(res);
      void navigate({ to: '/i/$issueId', params: { issueId: target.publicId } });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setMissing(target.publicId);
      else setMessage(userMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const camera = useCamera((text) => void open(text));
  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    const text = await decodeFile(file).catch(() => null);
    if (text) await open(text);
    else setMessage('No QR code found in that photo. Try a closer, sharper shot.');
  };

  return (
    <div className="ticket-page scan">
      <h1>Scan a tag</h1>
      <section className="card" aria-label="Camera">
        <div className="viewfinder" data-live={camera.state === 'scanning'}>
          <video ref={camera.video} className="scan-video" playsInline muted hidden={camera.state !== 'scanning'} />
          {camera.state !== 'scanning' && <QrCode size={72} strokeWidth={1} aria-hidden="true" />}
          <span className="viewfinder-corners" aria-hidden="true" />
        </div>
        {CAMERA_HINT[camera.state] && <p role="status">{CAMERA_HINT[camera.state]}</p>}
        {camera.state === 'scanning' ? (
          <button type="button" onClick={camera.stop}><Square size={16} />Stop camera</button>
        ) : (
          <button type="button" className="primary" onClick={() => void camera.start()} disabled={camera.state === 'starting'}><Camera size={18} />Scan with camera</button>
        )}
        <label className="button">
          <ImageUp size={18} />Read a QR from a photo
          <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => void onPhoto(e.target.files?.[0])} />
        </label>
      </section>
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        void open(manual);
      }}>
        <label>
          Issue ID
          <input className="mono" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="NITW-INFRA-MHOST-7K4Q9M" autoCapitalize="characters" spellCheck={false} />
        </label>
        <button type="submit" disabled={busy || !manual.trim()}><Search size={18} />{busy ? 'Looking up…' : 'Look up'}</button>
        {manual.trim() && !isPublicId(manual.trim().toUpperCase()) && !manual.includes('/') && (
          <p className="hint">IDs look like NITW-INFRA-ZONE-XXXXXX.</p>
        )}
      </form>
      {message && <p className="problem" role="alert">{message}</p>}
      {missing && <IssueNotFound id={missing} />}
    </div>
  );
}
