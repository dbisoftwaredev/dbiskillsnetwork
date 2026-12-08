'use client';

import { useEffect, useId, useState } from 'react';
import type { AdminCall } from './operations';

export interface AdminUserOption {
  id: string;
  email: string;
  accountType: string;
  displayName?: string | null;
  handle?: string | null;
  state?: string | null;
  lga?: string | null;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function UserAutocomplete({
  call,
  label = 'Candidate (name, username, email, or user ID)',
  selected,
  onSelect,
}: {
  call: AdminCall;
  label?: string;
  selected: AdminUserOption | null;
  onSelect: (user: AdminUserOption | null, rawEmail?: string) => void;
}) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AdminUserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    const trimmed = query.trim();
    if (selected || trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      call<AdminUserOption[]>('/users?q=' + encodeURIComponent(trimmed) + '&limit=10')
        .then((rows) => {
          if (cancelled) return;
          setResults(rows);
          setActiveIndex(rows.length > 0 ? 0 : -1);
          setOpen(true);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [call, query, selected]);

  function pick(option: AdminUserOption) {
    onSelect(option);
    setQuery('');
    setResults([]);
    setOpen(false);
  }

  if (selected) {
    const loc = [selected.lga, selected.state].filter(Boolean).join(', ');
    return (
      <div className="pa-autocomplete">
        <span className="pa-label">{label}</span>
        <div className="pa-selected">
          <div>
            <strong>{selected.displayName || selected.email}</strong>
            <div className="pa-meta">
              {selected.handle ? `@${selected.handle} · ` : ''}
              {selected.email}
              {loc ? ` · ${loc}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setQuery('');
            }}
          >
            Change
          </button>
        </div>
        <input type="hidden" name="userId" value={selected.id} />
      </div>
    );
  }

  return (
    <div className="pa-autocomplete">
      <label>
        {label}
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          placeholder="Search by name, @username, email, or user ID..."
          value={query}
          onFocus={() => results.length > 0 && setOpen(true)}
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            const trimmed = next.trim();
            onSelect(null, trimmed.includes('@') || uuidPattern.test(trimmed) ? trimmed : undefined);
          }}
          onKeyDown={(event) => {
            if (!open || results.length === 0) return;
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActiveIndex((prev) => Math.min(prev + 1, results.length - 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActiveIndex((prev) => Math.max(prev - 1, 0));
            } else if (event.key === 'Enter' && activeIndex >= 0 && results[activeIndex]) {
              event.preventDefault();
              pick(results[activeIndex]);
            } else if (event.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
      </label>
      {loading && <p className="pa-meta">Searching users...</p>}
      {open && !loading && results.length > 0 && (
        <ul id={listId} role="listbox" className="pa-dropdown">
          {results.map((item, idx) => {
            const loc = [item.lga, item.state].filter(Boolean).join(', ');
            return (
              <li key={item.id} role="option" aria-selected={idx === activeIndex}>
                <button
                  type="button"
                  className={idx === activeIndex ? 'pa-option active' : 'pa-option'}
                  onClick={() => pick(item)}
                >
                  <strong>{item.displayName || item.email}</strong>
                  <span className="pa-meta">
                    {item.handle ? `@${item.handle} · ` : ''}
                    {item.email}
                    {loc ? ` · ${loc}` : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open && !loading && query.trim().length >= 2 && results.length === 0 && (
        <p className="pa-meta">No matching users found. You can also enter an exact email address.</p>
      )}
    </div>
  );
}
