'use client';

import { useEffect, useMemo, useState } from 'react';
import { redirect } from 'next/navigation';

const API_VERSIONS = ['2024-01-01', '2024-06-01', '2025-01-01'];
const LATEST_API_VERSION = API_VERSIONS[API_VERSIONS.length - 1];
const ROLLBACK_WINDOW_MS = 72 * 60 * 60 * 1000;
const STORAGE_KEY = 'api-version-pinning';

const BREAKING_CHANGES: Record<string, string[]> = {
  '2024-06-01': [
    '`GET /v1/charges` now returns `amount_cents` instead of `amount`.',
    'Webhook payloads include a `version` field; unknown fields are no longer stripped.',
  ],
  '2025-01-01': [
    '`POST /v1/refunds` requires an `idempotency_key` header.',
    'Pagination cursors are opaque strings; `page` query param is removed.',
    'Error responses use `{ error: { code, message } }` instead of `{ message }`.',
  ],
};

interface VersionState {
  current: string;
  upgradedAt: number | null;
  previous: string | null;
}

interface AuditEntry {
  action: string;
  from: string;
  to: string;
  at: number;
}

function loadState(): VersionState {
  if (typeof window === 'undefined') {
    return { current: API_VERSIONS[0], upgradedAt: null, previous: null };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as VersionState;
  } catch {
    // ignore malformed storage
  }
  return { current: API_VERSIONS[0], upgradedAt: null, previous: null };
}

function recordAudit(entry: AuditEntry) {
  if (typeof window === 'undefined') return;
  try {
    const key = 'audit-log';
    const raw = window.localStorage.getItem(key);
    const log: AuditEntry[] = raw ? JSON.parse(raw) : [];
    log.push(entry);
    window.localStorage.setItem(key, JSON.stringify(log));
  } catch {
    // ignore storage failures
  }
}

export default function DevelopersRootPage() {
  const [state, setState] = useState<VersionState>(() => loadState());
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  }, [state]);

  const nextVersion = useMemo(() => {
    const idx = API_VERSIONS.indexOf(state.current);
    return idx >= 0 && idx < API_VERSIONS.length - 1 ? API_VERSIONS[idx + 1] : null;
  }, [state.current]);

  const canRollback = useMemo(() => {
    if (!state.previous || !state.upgradedAt) return false;
    return Date.now() - state.upgradedAt <= ROLLBACK_WINDOW_MS;
  }, [state.previous, state.upgradedAt]);

  const handleUpgrade = () => {
    if (!nextVersion || !confirmed) return;
    const now = Date.now();
    recordAudit({ action: 'api_version.upgrade', from: state.current, to: nextVersion, at: now });
    setState({ current: nextVersion, upgradedAt: now, previous: state.current });
    setShowUpgrade(false);
    setConfirmed(false);
  };

  const handleRollback = () => {
    if (!canRollback || !state.previous) return;
    const now = Date.now();
    recordAudit({ action: 'api_version.rollback', from: state.current, to: state.previous, at: now });
    setState({ current: state.previous, upgradedAt: null, previous: null });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">API Version</h1>
        <p className="text-sm text-muted-foreground">
          Pin the API version your account uses and upgrade on your own schedule.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border p-4">
          <div className="text-sm text-muted-foreground">Current version</div>
          <div className="mt-1 font-mono text-lg">{state.current}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-sm text-muted-foreground">Latest available</div>
          <div className="mt-1 font-mono text-lg">{LATEST_API_VERSION}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        {nextVersion ? (
          <button
            type="button"
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            onClick={() => {
              setShowUpgrade(true);
              setConfirmed(false);
            }}
          >
            Upgrade to {nextVersion}
          </button>
        ) : (
          <span className="text-sm text-muted-foreground">You are on the latest API version.</span>
        )}

        {canRollback && (
          <button
            type="button"
            className="rounded-md border px-4 py-2 text-sm font-medium"
            onClick={handleRollback}
          >
            Roll back to {state.previous}
          </button>
        )}
      </div>

      {canRollback && state.upgradedAt && (
        <p className="text-xs text-muted-foreground">
          Rollback available until{' '}
          {new Date(state.upgradedAt + ROLLBACK_WINDOW_MS).toLocaleString()}.
        </p>
      )}

      {showUpgrade && nextVersion && (
        <div className="rounded-lg border p-4">
          <h2 className="text-lg font-semibold">Upgrade to {nextVersion}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Review the breaking changes before upgrading. You can roll back within 72 hours.
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {(BREAKING_CHANGES[nextVersion] ?? ['No documented breaking changes.']).map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I understand these breaking changes and want to upgrade.
          </label>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              disabled={!confirmed}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
              onClick={handleUpgrade}
            >
              Confirm upgrade
            </button>
            <button
              type="button"
              className="rounded-md border px-4 py-2 text-sm font-medium"
              onClick={() => {
                setShowUpgrade(false);
                setConfirmed(false);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
