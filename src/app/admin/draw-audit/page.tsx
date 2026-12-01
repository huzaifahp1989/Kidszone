'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components';

const adminHeaders = { 'x-admin-auth': 'true' };

type AuditEntry = {
  id: string;
  action: string;
  winner_name: string | null;
  week_start_date: string | null;
  user_id: string | null;
  notify_sent: boolean | null;
  actor: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

const ACTION_LABELS: Record<string, string> = {
  winner_added: 'Winner added',
  winner_removed: 'Winner removed',
};

function formatTimestamp(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-GB', { timeZone: 'UTC' });
}

export default function AdminDrawAuditPage() {
  const router = useRouter();
  const [entries, setEntries] = React.useState<AuditEntry[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [setupRequired, setSetupRequired] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const auth = sessionStorage.getItem('adminAuth') || localStorage.getItem('admin_auth');
      if (auth !== 'true') {
        router.push('/admin/login');
        return;
      }

      const res = await fetch('/api/admin/weekly-draw-audit', { headers: adminHeaders, cache: 'no-store' });
      const data = await res.json();
      if (data?.setupRequired) {
        setSetupRequired(true);
        setEntries([]);
        return;
      }
      if (!res.ok) throw new Error(data?.error || 'Failed to load audit log');
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setSetupRequired(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load audit log');
    } finally {
      setLoading(false);
    }
  }, [router]);

  React.useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black text-slate-900">Draw Audit Log</h1>
            <p className="text-sm text-slate-600">Every winner added or removed, with who did it and when.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => router.push('/admin')}>
              ← Admin home
            </Button>
            <Button variant="outline" onClick={load} disabled={loading}>
              Refresh
            </Button>
          </div>
        </div>

        {setupRequired && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-bold">Database setup required</p>
            <p className="mt-1">
              Run <code className="rounded bg-white px-1">supabase/migrations/20261201_weekly_draw_audit.sql</code> in
              the Supabase SQL editor, then refresh.
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <p className="p-6 text-sm text-slate-500">Loading…</p>
          ) : entries.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No draw actions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">When (UTC)</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Winner</th>
                    <th className="px-4 py-3">Week</th>
                    <th className="px-4 py-3">Email sent</th>
                    <th className="px-4 py-3">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="align-top">
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatTimestamp(entry.created_at)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                            entry.action === 'winner_removed'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {ACTION_LABELS[entry.action] || entry.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{entry.winner_name || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{entry.week_start_date || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {entry.notify_sent == null ? '—' : entry.notify_sent ? 'Yes' : 'No'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{entry.actor || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
