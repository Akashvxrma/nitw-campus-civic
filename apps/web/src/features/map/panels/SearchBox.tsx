import { Search } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { search, type SearchEntry } from '../../../vendor/search.js';

type Props = { index: SearchEntry[]; query: string; onQuery: (q: string) => void; onPlace: (entry: SearchEntry) => void };

export function SearchBox({ index, query, onQuery, onPlace }: Props) {
  const [text, setText] = useState(query);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(query);
  // "Reset filters" clears the query from outside, so the box must follow.
  if (query !== seen) {
    setSeen(query);
    if (query !== text.trim()) setText(query);
  }
  const listId = useId();
  const hits = open ? search(index, text, 6) : [];

  // Reports are filtered by the same text once typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => onQuery(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text, onQuery]);

  const choose = (entry: SearchEntry) => {
    setText('');
    setOpen(false);
    onQuery('');
    onPlace(entry);
  };

  return (
    <div className="search">
      <Search size={17} aria-hidden="true" />
      <input
        type="search"
        value={text}
        maxLength={80}
        placeholder="Building, hostel, room or report ID"
        aria-label="Search the campus"
        aria-controls={listId}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'Enter' && hits[0]) choose(hits[0]);
        }}
      />
      <ul id={listId} className="search-hits" hidden={!hits.length}>
        {hits.map((hit, i) => (
          <li key={`${hit.anchor ?? hit.name}-${i}`}>
            <button type="button" onClick={() => choose(hit)}>
              <strong>{hit.name}</strong>
              <span>{hit.within ?? hit.kind}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
