import { useCallback, useEffect, useRef, useState } from 'react';
import changelog from '@/data/changelog.json';
import { getItem, setItem } from '@/lib/local-store';

export interface ChangelogEntry {
  date: string;
  title: string;
  description: string;
  link?: string;
}

const READ_KEY = 'whats-new:read-ids';

function entryId(entry: ChangelogEntry): string {
  return `${entry.date}:${entry.title}`;
}

function loadReadIds(): string[] {
  try {
    const raw = getItem(READ_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function saveReadIds(ids: string[]): void {
  try {
    setItem(READ_KEY, JSON.stringify(ids));
  } catch {
    // ignore persistence failures
  }
}

export default function WhatsNewPanel() {
  const entries = changelog as ChangelogEntry[];
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>([]);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReadIds(loadReadIds());
  }, []);

  const hasUnread = entries.some((entry) => !readIds.includes(entryId(entry)));

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  const openPanel = useCallback(() => {
    setOpen(true);
    const allIds = entries.map(entryId);
    setReadIds(allIds);
    saveReadIds(allIds);
  }, [entries]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    panelRef.current?.focus();
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? close() : openPanel())}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={hasUnread ? "What's new (unread updates)" : "What's new"}
        className="relative inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-gray-700 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <span>What&apos;s new</span>
        {hasUnread && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 h-2 w-2 rounded-full bg-blue-600"
          />
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="What's new"
          tabIndex={-1}
          className="absolute right-0 z-50 mt-2 w-80 max-h-96 overflow-y-auto rounded-lg border border-gray-200 bg-white p-4 shadow-lg focus:outline-none"
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900">What&apos;s new</h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="rounded p-1 text-gray-500 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              &times;
            </button>
          </div>
          <ul className="space-y-3">
            {entries.map((entry) => (
              <li key={entryId(entry)} className="border-b border-gray-100 pb-3 last:border-b-0 last:pb-0">
                <p className="text-xs text-gray-500">{entry.date}</p>
                <p className="text-sm font-medium text-gray-900">{entry.title}</p>
                <p className="text-sm text-gray-600">{entry.description}</p>
                {entry.link && (
                  <a
                    href={entry.link}
                    className="mt-1 inline-block text-sm text-blue-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    Learn more
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
