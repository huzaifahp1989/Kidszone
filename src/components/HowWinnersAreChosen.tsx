'use client';

import React from 'react';
import { Trophy, Star, Sparkles, CalendarCheck, ShieldCheck, Award } from 'lucide-react';
import {
  WEEKLY_DRAW_MIN_POINTS,
  MONTHLY_STAR_MIN_POINTS,
  QUARTERLY_DRAW_MIN_STARS,
  MAX_WEEKLY_STARS,
  WEEKLY_STAR_DAY_THRESHOLDS,
  getNextWeeklyStarTarget,
} from '@/lib/leaderboard-rules';

export type WinnersProgress = {
  weeklyQualified: boolean;
  pointsToDraw: number;
  activeDays: number;
  weeklyStars: number;
  monthlyPoints: number | null;
  quarterlyStars: number | null;
};

type Props = {
  /** Learners who have qualified for this week's draw (feature B). */
  qualifiedCount: number;
  /** Most recently announced winner, if any (feature B). */
  lastWinnerName: string | null;
  /** The signed-in learner's own progress (feature C). Null when signed out. */
  progress: WinnersProgress | null;
  /** Show the live draw numbers and personal progress (weekly view only). */
  showLive: boolean;
};

function plural(n: number, word: string): string {
  return `${word}${n === 1 ? '' : 's'}`;
}

export function HowWinnersAreChosen({ qualifiedCount, lastWinnerName, progress, showLive }: Props) {
  const starDays = WEEKLY_STAR_DAY_THRESHOLDS.join(', ');
  const nextStarTarget = progress ? getNextWeeklyStarTarget(progress.activeDays) : null;

  const rules: { icon: React.ReactNode; title: string; body: React.ReactNode }[] = [
    {
      icon: <Trophy size={18} className="text-teal-600" />,
      title: 'Weekly draw',
      body: (
        <>
          Earn <strong>more than {WEEKLY_DRAW_MIN_POINTS} points</strong> in a week (Saturday to Friday) to qualify for
          that week’s draw.
        </>
      ),
    },
    {
      icon: <ShieldCheck size={18} className="text-teal-600" />,
      title: 'How winners are picked',
      body: (
        <>
          Everyone who qualifies is entered. A <strong>random shortlist</strong> is drawn and an admin{' '}
          <strong>confirms the winners</strong> — your rank on the board does not decide it.
        </>
      ),
    },
    {
      icon: <Star size={18} className="text-amber-500" />,
      title: 'Weekly stars',
      body: (
        <>
          Being active on <strong>{starDays} days</strong> in a week earns <strong>1, 2 or 3 stars</strong>. The top
          ranks also receive Gold, Silver or Bronze certificates with bonus points.
        </>
      ),
    },
    {
      icon: <CalendarCheck size={18} className="text-violet-600" />,
      title: 'Monthly star',
      body: (
        <>
          Reach <strong>{MONTHLY_STAR_MIN_POINTS.toLocaleString()} points</strong> in a month to earn the monthly star.
        </>
      ),
    },
    {
      icon: <Sparkles size={18} className="text-teal-600" />,
      title: 'Quarterly draw',
      body: (
        <>
          Collect at least <strong>{QUARTERLY_DRAW_MIN_STARS} stars</strong> in a quarter to join the quarterly draw —
          every extra star gives you more entries.
        </>
      ),
    },
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-teal-300/40 bg-white shadow-lg">
      <header className="bg-gradient-to-r from-teal-600 to-teal-700 px-5 py-4 text-white">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Award size={20} /> How winners are chosen
        </h2>
        <p className="mt-1 text-sm text-white/85">
          The leaderboard shows who is most active. Winners are not simply the top of the board — here is exactly how it
          works.
        </p>
      </header>

      <div className="space-y-5 p-5">
        {showLive ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-teal-700">This week’s draw</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-teal-900">{qualifiedCount}</p>
              <p className="text-sm text-teal-800">
                {plural(qualifiedCount, 'learner')} qualified so far (above {WEEKLY_DRAW_MIN_POINTS} weekly points)
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Latest winner</p>
              <p className="mt-1 break-words text-2xl font-black text-amber-900">{lastWinnerName || '—'}</p>
              <p className="text-sm text-amber-800">Winners are confirmed each week once the week closes.</p>
            </div>
          </div>
        ) : null}

        <ul className="space-y-3">
          {rules.map((rule) => (
            <li key={rule.title} className="flex items-start gap-3">
              <span className="mt-0.5 shrink-0">{rule.icon}</span>
              <span className="text-sm text-slate-700">
                <span className="font-bold text-slate-900">{rule.title}: </span>
                {rule.body}
              </span>
            </li>
          ))}
        </ul>

        {showLive && progress ? (
          <div className="rounded-xl border border-violet-200 bg-violet-50 p-4">
            <p className="mb-3 text-sm font-bold text-violet-800">Your progress</p>
            <div className="space-y-2 text-sm text-slate-700">
              <div className="flex items-center justify-between gap-3">
                <span>Weekly draw</span>
                <span className="text-right font-bold text-slate-900">
                  {progress.weeklyQualified
                    ? 'In the draw 🎉'
                    : `${progress.pointsToDraw} more ${plural(progress.pointsToDraw, 'point')}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Weekly stars</span>
                <span className="text-right font-bold text-slate-900">
                  {progress.weeklyStars}/{MAX_WEEKLY_STARS} ⭐ · {progress.activeDays} active{' '}
                  {plural(progress.activeDays, 'day')}
                  {nextStarTarget != null ? ` (next star at ${nextStarTarget} days)` : ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Monthly star</span>
                <span className="text-right font-bold text-slate-900">
                  {progress.monthlyPoints ?? 0} / {MONTHLY_STAR_MIN_POINTS.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Quarterly draw</span>
                <span className="text-right font-bold text-slate-900">
                  {progress.quarterlyStars == null
                    ? '—'
                    : `${progress.quarterlyStars} / ${QUARTERLY_DRAW_MIN_STARS} ⭐`}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
