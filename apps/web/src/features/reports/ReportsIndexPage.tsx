import { REPORT_TOPIC_IDS, topicOf } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import '../../styles/insights.css';

export function ReportsIndexPage() {
  return (
    <section className="insights" aria-labelledby="reports-title">
      <header>
        <h1 id="reports-title">Thematic reports</h1>
        <p className="hint">Chronic campus problems, by zone and building, each with an open CSV that names nobody.</p>
      </header>
      <ul className="tiles linked">
        {REPORT_TOPIC_IDS.map((topic) => (
          <li key={topic}>
            <h2><Link to="/reports/$topic" params={{ topic }}>{topicOf(topic).title}<ArrowRight size={18} /></Link></h2>
            <p className="hint">{topicOf(topic).summary}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
