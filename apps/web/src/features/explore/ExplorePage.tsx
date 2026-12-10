import { EXAMPLE_PROMPTS, QUESTION_MAX, type ExploreAnswer } from '@nitw/shared';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CornerDownLeft, Info, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../lib/api-client';
import { unwrap, userMessage } from '../../lib/errors';
import '../../styles/insights.css';
import { ExploreChart } from './ExploreChart';

function Examples({ examples, onPick }: { examples: string[]; onPick: (q: string) => void }) {
  return (
    <ul className="chips prompts">
      {examples.map((q) => (
        <li key={q}><button type="button" onClick={() => onPick(q)}><CornerDownLeft size={15} />{q}</button></li>
      ))}
    </ul>
  );
}

function Answer({ answer }: { answer: Extract<ExploreAnswer, { kind: 'answer' }> }) {
  return (
    <div className="panel">
      <p className="disclaimer"><Info size={16} />{answer.disclaimer}</p>
      <h2>{answer.summary}</h2>
      {answer.chart.data.length > 0 && (
        <>
          <h3>{answer.chart.title}</h3>
          <ExploreChart chart={answer.chart} weekly={answer.query.intent === 'weekly_trend'} />
        </>
      )}
      {answer.issues.length > 0 && (
        <>
          <h3>Issues behind this</h3>
          <ul className="cited">
            {answer.issues.map((issue) => (
              <li key={issue.publicId}>
                <Link className="mono" to="/i/$issueId" params={{ issueId: issue.publicId }}>{issue.publicId}</Link>
                <span className="hint">{issue.place} · {issue.status} · <Link to="/zones/$zoneId" params={{ zoneId: issue.zoneCode }}>{issue.zoneCode}</Link></span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** FR-18: plain questions over the public maintenance record. */
export function ExplorePage() {
  const [question, setQuestion] = useState('');
  const ask = useMutation({ mutationFn: (q: string) => unwrap<ExploreAnswer>(api.api.explore.ask.$post({ json: { question: q } })) });
  const submit = (q: string) => {
    setQuestion(q);
    ask.mutate(q.trim());
  };

  return (
    <section className="insights" aria-labelledby="explore-title">
      <header>
        <h1 id="explore-title">Ask Campus AI</h1>
        <p className="hint">Questions about repairs, deadlines and open problems. Answers come only from issue records.</p>
      </header>
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim().length >= 3) submit(question);
        }}
      >
        <Sparkles size={20} aria-hidden="true" />
        <label className="visually-hidden" htmlFor="question">Your question</label>
        <input id="question" value={question} maxLength={QUESTION_MAX} placeholder="Which zone had the slowest water repairs this month?" onChange={(e) => setQuestion(e.target.value)} />
        <button type="submit" className="primary" disabled={question.trim().length < 3 || ask.isPending}>{ask.isPending ? 'Asking…' : 'Ask'}</button>
      </form>
      {ask.error && <p className="problem" role="alert">{userMessage(ask.error)}</p>}
      <div className="stack" aria-live="polite">
        {ask.data?.kind === 'answer' && <Answer answer={ask.data} />}
        {ask.data?.kind === 'clarify' && (
          <div className="panel">
            <p>{ask.data.message}</p>
            <Examples examples={ask.data.examples} onPick={submit} />
          </div>
        )}
        {!ask.data && !ask.isPending && <Examples examples={EXAMPLE_PROMPTS} onPick={submit} />}
      </div>
    </section>
  );
}
