import { Link } from '@tanstack/react-router';
import { CircleCheck, CloudOff } from 'lucide-react';
import { apiBaseUrl } from '../../lib/api-client';
import type { Submitted } from './outbox/outbox';

export function Outcome({ result, onAnother }: { result: Submitted; onAnother: () => void }) {
  return (
    <div className="report-card" role="status">
      {result.status === 'sent' ? (
        <>
          <h1 className="outcome-title"><CircleCheck size={26} />Report filed</h1>
          <p className="board public-id mono">{result.issue.publicId}</p>
          <Link to="/i/$issueId" params={{ issueId: result.issue.publicId }} className="button primary">
            View issue
          </Link>
          <div className="prints">
            {result.issue.evidence.map((path) =>
              /\.(mp4|webm)$/.test(path) ? (
                <video key={path} src={new URL(path, apiBaseUrl).href} controls playsInline />
              ) : (
                <img key={path} src={new URL(path, apiBaseUrl).href} alt="Uploaded evidence" />
              ),
            )}
          </div>
        </>
      ) : (
        <>
          <h1 className="outcome-title"><CloudOff size={26} />Saved on this device</h1>
          <p>There is no connection. Your report will be sent automatically when you are back online.</p>
        </>
      )}
      <button type="button" className="soft" onClick={onAnother}>
        Report another problem
      </button>
      <Link to="/map" className="button ghost">See the campus map</Link>
    </div>
  );
}
