import { MAX_PHOTOS } from '@nitw/shared';
import { useEffect, useState } from 'react';
import { BlurCanvas } from './BlurCanvas';
import { addFiles, NO_MEDIA, type Media } from './media/capture';
import { loadDetector } from './media/faces';

type Props = { media: Media; setMedia: (m: Media) => void; confirmed: boolean; setConfirmed: (v: boolean) => void; onNext: () => void };

function Picker({ label, camera, primary, onFiles }: { label: string; camera?: boolean; primary?: boolean; onFiles: (f: File[]) => void }) {
  return (
    <label className={primary ? 'pick primary' : 'pick'}>
      {label}
      <input
        type="file"
        className="visually-hidden"
        accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/webm"
        capture={camera ? 'environment' : undefined}
        multiple={!camera}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ''; // drops the browser's hold on the originals
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}

export function MediaStep({ media, setMedia, confirmed, setConfirmed, onNext }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasMedia = media.photos.length > 0 || media.video !== null;

  // Warm the detector now, so a slow first load is less likely to hit the deadline.
  useEffect(() => void loadDetector().catch(() => undefined), []);

  const onFiles = (files: File[]) => {
    setBusy(true);
    setError(null);
    addFiles(media, files)
      .then((next) => {
        setMedia(next);
        setConfirmed(false);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'That file could not be used'))
      .finally(() => setBusy(false));
  };

  return (
    <>
      <h2>Show the problem</h2>
      <p className="hint">Photograph the fixture: the tap, switchboard or leak. No people, and never inside private sleeping rooms.</p>
      {media.photos.map((photo, i) => (
        <figure key={photo.id} className="shot">
          <BlurCanvas source={photo.canvas} label={`Photo ${i + 1}`} />
          <figcaption>
            <span>
              {photo.autoChecked
                ? `${photo.faces ? 'Faces blurred automatically.' : 'No faces found.'} Tap or drag to blur plates, ID cards or anything missed.`
                : 'Automatic face blur is unavailable. Tap or drag to blur sensitive areas.'}
            </span>
            <button type="button" onClick={() => setMedia({ ...media, photos: media.photos.filter((p) => p.id !== photo.id) })}>
              Remove
            </button>
          </figcaption>
        </figure>
      ))}
      {media.video && (
        <figure className="shot">
          <video src={media.video.url} controls playsInline />
          <figcaption>
            <span>Videos cannot be blurred. Check that no face, plate or ID card is visible.</span>
            <button type="button" onClick={() => setMedia(NO_MEDIA)}>
              Remove
            </button>
          </figcaption>
        </figure>
      )}
      {busy && <p role="status">Preparing and checking for faces…</p>}
      {error && <p className="problem" role="alert">{error}</p>}
      {!busy && !media.video && media.photos.length < MAX_PHOTOS && (
        <div className="picks">
          <Picker label="Quick camera" camera primary={!hasMedia} onFiles={onFiles} />
          <Picker label="Choose from gallery" onFiles={onFiles} />
        </div>
      )}
      {hasMedia ? (
        <>
          <label className="check">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            I checked: no faces, number plates or ID cards are readable
          </label>
          <button type="button" className="primary" disabled={!confirmed || busy} onClick={onNext}>
            Confirm location
          </button>
        </>
      ) : (
        <button type="button" className="ghost" disabled={busy} onClick={onNext}>
          Continue without a photo
        </button>
      )}
    </>
  );
}
