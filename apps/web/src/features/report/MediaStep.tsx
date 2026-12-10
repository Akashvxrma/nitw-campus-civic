import { MAX_PHOTOS } from '@nitw/shared';
import { ArrowRight, Camera, Images, ShieldCheck, Trash2, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BlurCanvas } from './BlurCanvas';
import { addFiles, NO_MEDIA, type Media } from './media/capture';
import { loadDetector } from './media/faces';

type Props = { media: Media; setMedia: (m: Media) => void; confirmed: boolean; setConfirmed: (v: boolean) => void; onNext: () => void };

type PickerProps = { label: string; icon: LucideIcon; camera?: boolean; primary?: boolean; onFiles: (f: File[]) => void };

function Picker({ label, icon: Icon, camera, primary, onFiles }: PickerProps) {
  return (
    <label className={primary ? 'pick primary' : 'pick'}>
      <Icon size={primary ? 30 : 20} />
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
      <p className="privacy-note"><ShieldCheck size={18} />Photograph the fixture: the tap, switchboard or leak. No people, and never inside private sleeping rooms.</p>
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
              <Trash2 size={16} />Remove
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
              <Trash2 size={16} />Remove
            </button>
          </figcaption>
        </figure>
      )}
      {busy && <p role="status">Preparing and checking for faces…</p>}
      {error && <p className="problem" role="alert">{error}</p>}
      {!busy && !media.video && media.photos.length < MAX_PHOTOS && (
        <div
          className="picks"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const files = [...e.dataTransfer.files];
            if (files.length) onFiles(files);
          }}
        >
          <Picker label="Quick camera" icon={Camera} camera primary={!hasMedia} onFiles={onFiles} />
          <Picker label="Choose from gallery" icon={Images} onFiles={onFiles} />
          <p className="hint drop-hint">or drop a photo or short video here</p>
        </div>
      )}
      {hasMedia ? (
        <>
          <label className="check">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            I checked: no faces, number plates or ID cards are readable
          </label>
          <button type="button" className="primary" disabled={!confirmed || busy} onClick={onNext}>
            Confirm location<ArrowRight size={18} />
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
