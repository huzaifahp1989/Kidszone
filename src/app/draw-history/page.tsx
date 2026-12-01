'use client';

import React from 'react';
import Link from 'next/link';
import { Trophy, CalendarDays, ArrowLeft } from 'lucide-react';
import {
  formatWeekLabel,
  groupWinnersByWeek,
  type WeeklyWinnerAnnouncement,
} from '@/lib/weekly-winner-display';

export default function DrawHistoryPage() {
  const [winners, setWinners] = React.useState<WeeklyWinnerAnnouncement[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/weekly-winners?t=${Date.now()}`, { cache: 'no-store' });
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(json?.error || 'Could not load draw history');
        setWinners(Array.isArray(json?.winners) ? json.winners : []);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load draw history');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const grouped = React.useMemo(() => groupWinnersByWeek(winners), [winners]);

  return (
    <div className="min-h-screen bg-teal-50 pattern-islamic">
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 md:space-y-8">
        <div className="space-y-4 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#fbbf24]/30 bg-[#fffbeb] px-4 py-2">
            <Trophy size={16} className="text-[#f59e0b]" />
            <span className="text-sm font-semibold text-[#b45309]">Weekly Draw History</span>
          </div>
          <h1 className="text-4xl font-bold text-teal-900 md:text-5xl">Draw History</h1>
          <p className="text-lg text-sand-700">
            Every week we take a random shortlist from everyone who earned more than 150 weekly points, and an admin
            confirms the winners. Here are the learners who have been announced so far.
          </p>
        </div>

        <div className="flex justify-center">
          <Link
            href="/leaderboard"
            className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-white px-5 py-3 text-sm font-bold text-teal-700 shadow-sm transition hover:bg-teal-50"
          >
            <ArrowLeft size={18} /> Back to leaderboard
          </Link>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-teal-300/30 bg-white p-8 shadow-lg">
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded bg-teal-100" />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
            {error}
          </div>
        ) : grouped.length === 0 ? (
          <div className="rounded-2xl border border-teal-300/30 bg-white p-8 text-center shadow-lg">
            <Trophy size={48} className="mx-auto mb-4 text-teal-300" />
            <p className="font-semibold text-teal-900">No draws announced yet</p>
            <p className="text-sand-700">The first winners will be listed here once they are confirmed.</p>
          </div>
        ) : (
          <ol className="space-y-5">
            {grouped.map(({ weekStartDate, winners: weekWinners }) => (
              <li key={weekStartDate} className="overflow-hidden rounded-2xl border border-teal-200 bg-white shadow-sm">
                <div className="flex items-center gap-2 bg-gradient-to-r from-teal-600 to-teal-700 px-4 py-3 text-white">
                  <CalendarDays size={18} />
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Week of</p>
                    <h2 className="text-sm font-bold">{formatWeekLabel(weekStartDate)}</h2>
                  </div>
                  <span className="ml-auto rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
                    {weekWinners.length} {weekWinners.length === 1 ? 'winner' : 'winners'}
                  </span>
                </div>
                <ul className="divide-y divide-teal-100">
                  {weekWinners.map((winner) => (
                    <li key={winner.id} className="flex items-start gap-2 px-4 py-3">
                      <span aria-hidden className="shrink-0">🏆</span>
                      <div className="min-w-0">
                        <p className="break-words font-bold text-teal-900">{winner.winner_name}</p>
                        {winner.madrasah_name?.trim() ? (
                          <p className="mt-0.5 break-words text-xs text-sand-600">{winner.madrasah_name}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
