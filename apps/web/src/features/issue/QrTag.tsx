import { Check, Copy, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { drawPlacard } from './placard';

/** FR-10: a printable tag encoding the permanent /i/<id> link. The encoder loads on demand. */
export function QrTag({ publicId }: { publicId: string }) {
  const link = `${window.location.origin}/i/${publicId}`;
  const [image, setImage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    drawPlacard(link, publicId)
      .then((url) => live && setImage(url))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [link, publicId]);

  return (
    <section className="card qr-tag" aria-label="QR tag">
      <div className="qr-copy">
        <h2>Issue tag</h2>
        <p className="hint">Print it and fix it at the spot. Scanning opens this page.</p>
        <p className="qr-id mono">{publicId}</p>
      </div>
      {image ? <img src={image} alt={`QR code for ${publicId}`} width={150} height={195} /> : <p role="status">{failed ? 'The QR code could not be drawn.' : 'Drawing QR code…'}</p>}
      <div className="qr-actions">
        {image && <a className="button soft" href={image} download={`${publicId}-tag.png`}><Download size={18} />Download Printable Tag</a>}
        <button type="button" onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true))}>
          {copied ? <Check size={18} /> : <Copy size={18} />}{copied ? 'Link copied' : 'Copy link'}
        </button>
      </div>
    </section>
  );
}
