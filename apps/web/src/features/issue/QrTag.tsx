import { useEffect, useState } from 'react';

/** FR-10: a printable tag encoding the permanent /i/<id> link. The encoder loads on demand. */
export function QrTag({ publicId }: { publicId: string }) {
  const link = `${window.location.origin}/i/${publicId}`;
  const [image, setImage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    import('qrcode')
      .then(({ toDataURL }) => toDataURL(link, { errorCorrectionLevel: 'M', margin: 2, width: 480, color: { dark: '#0b0c0d', light: '#ffffff' } }))
      .then((url) => live && setImage(url))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [link]);

  return (
    <section className="qr-tag" aria-label="QR tag">
      <h2>Issue tag</h2>
      {image ? <img src={image} alt={`QR code for ${publicId}`} width={240} height={240} /> : <p role="status">{failed ? 'The QR code could not be drawn.' : 'Drawing QR code…'}</p>}
      <p className="qr-id">{publicId}</p>
      <div className="qr-actions">
        {image && <a className="button" href={image} download={`${publicId}.png`}>Download QR</a>}
        <button type="button" onClick={() => void navigator.clipboard?.writeText(link)}>Copy link</button>
      </div>
    </section>
  );
}
