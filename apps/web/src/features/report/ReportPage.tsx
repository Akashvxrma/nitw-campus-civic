import { getRouteApi, Link } from '@tanstack/react-router';
import { Check, LogIn, Send } from 'lucide-react';
import { useSession } from '../../lib/session';
import '../../styles/report.css';
import { AiSuggest } from './AiSuggest';
import { DetailsStep } from './DetailsStep';
import { DuplicateBanner } from './DuplicateBanner';
import { LocationStep } from './LocationStep';
import { MediaStep } from './MediaStep';
import { draftOwner } from './outbox';
import { Outcome } from './Outcome';
import { PinMap } from './PinMap';
import { Preview } from './Preview';
import { QueuedDrafts } from './QueuedDrafts';
import { useReport } from './useReport';

const route = getRouteApi('/report');
const STEPS = ['Evidence & Privacy', 'Pin & Building', 'Details & Submit'];

export function ReportPage() {
  const search = route.useSearch();
  const { ready } = useSession();
  const r = useReport(search);

  if (!ready) return <div className="page-state" role="status">Loading…</div>;
  if (!draftOwner()) {
    return (
      <div className="page-state">
        <h1>Report a problem</h1>
        <p>Sign in with your NITW account to report a problem.</p>
        <Link to="/auth" search={{ redirect: '/report' }} className="button primary">
          <LogIn size={18} />Sign in
        </Link>
      </div>
    );
  }
  if (r.result) return <div className="report"><Outcome result={r.result} onAnother={r.reset} /></div>;

  return (
    <div className={`report step-${r.step}`}>
      <div className="report-card">
        <ol className="steps" aria-label="Progress">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={r.step === i ? 'step' : undefined} data-done={i < r.step}>
              <button type="button" className="ghost" disabled={i >= r.step} onClick={() => r.setStep(i as 0 | 1 | 2)}>
                <span className="step-mark mono" aria-hidden="true">{i < r.step ? <Check size={14} /> : i + 1}</span>
                {label}
              </button>
            </li>
          ))}
        </ol>
        {r.step === 0 && (
          <>
            <QueuedDrafts />
            <MediaStep media={r.media} setMedia={r.setMedia} confirmed={r.confirmed} setConfirmed={r.setConfirmed} onNext={() => r.setStep(1)} />
          </>
        )}
        {r.step === 1 && r.campus.data && <LocationStep form={r.form} spot={r.spot} campus={r.campus.data} set={r.set} onNext={() => r.setStep(2)} />}
        {r.step === 1 && !r.campus.data && (
          <p role={r.campus.isError ? 'alert' : 'status'}>{r.campus.isError ? 'The campus map data could not load. Reload the page.' : 'Loading the campus…'}</p>
        )}
        {r.step === 2 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void r.submit();
            }}
          >
            <h1>Describe it</h1>
            {r.hasMedia && <AiSuggest media={r.media} title={r.form.title} set={r.set} />}
            <DetailsStep form={r.form} hasMedia={r.hasMedia} set={r.set} />
            {r.duplicates.candidates.length > 0 && (
              <DuplicateBanner candidates={r.duplicates.candidates} busy={r.duplicates.observing}
                onObserve={(id) => void r.duplicates.observe(id)} onSeparate={r.duplicates.separate} />
            )}
            <div className="inline-preview">
              <Preview evidence={r.evidence} hasMedia={r.hasMedia} />
            </div>
            {(r.error ?? r.problem) && <p className={r.error ? 'problem' : 'hint'} role="status">{r.error ?? r.problem}</p>}
            <button type="submit" className="primary" disabled={r.problem !== null || r.busy}>
              <Send size={18} />{r.busy ? 'Sending…' : 'Submit report'}
            </button>
          </form>
        )}
      </div>
      {r.step === 1 && <PinMap point={r.form.point} onPick={(point) => r.set({ point, floorLevel: null })} />}
      {r.step === 2 && r.hasMedia && (
        <div className="side-preview">
          <Preview evidence={r.evidence} hasMedia={r.hasMedia} />
        </div>
      )}
    </div>
  );
}
