import { Link } from '@tanstack/react-router';
import { apiBaseUrl } from '../../lib/api-client';
import type { Submitted } from './outbox/outbox';

export function Outcome({ result, onAnother }: { result: Submitted; onAnother: () => void }) {
  return (
    <div className="report-card" role="status">
      {result.status === 'sent' ? (
        <>
          <h2>Report filed</h2>
          <p className="public-id">{result.issue.publicId}</p>
          <Link to="/i/$issueId" params={{ issueId: result.issue.publicId }} className="primary view-issue">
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
          <h2>Saved on this device</h2>
          <p>There is no connection. Your report will be sent automatically when you are back online.</p>
        </>
      )}
      <button type="button" className="primary" onClick={onAnother}>
        Report another problem
      </button>
      <Link to="/map">See the campus map</Link>
    </div>
  );
}
