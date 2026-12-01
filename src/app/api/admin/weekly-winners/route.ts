import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/admin-auth';
import { validateMonthlyWinnerInput, type MonthlyWinnerAgeBracket } from '@/lib/monthly-winners';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { emailWinnerAnnouncement } from '@/lib/chat-email';
import { formatWeekLabel } from '@/lib/weekly-winner-display';

export const dynamic = 'force-dynamic';

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42P01' || /weekly_winner_announcements/i.test(String(error.message || ''));
}

/**
 * Best-effort lookup of the learner's own email and their parent's email, so a
 * winner announcement can reach the family. Falls back gracefully if the
 * optional `parent_email` column is not present.
 */
async function resolveWinnerEmails(userId: string): Promise<string[]> {
  const emails = new Set<string>();

  try {
    const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
    const authEmail = String((data as any)?.user?.email || '').trim().toLowerCase();
    if (authEmail.includes('@')) emails.add(authEmail);
  } catch (err) {
    console.warn('[weekly-winners] auth email lookup failed:', err);
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('email, parent_email')
      .eq('uid', userId)
      .maybeSingle();

    if (error && (String(error.code) === '42703' || String(error.code) === 'PGRST204')) {
      const fallback = await supabaseAdmin.from('users').select('email').eq('uid', userId).maybeSingle();
      const email = String((fallback.data as any)?.email || '').trim().toLowerCase();
      if (email.includes('@')) emails.add(email);
    } else if (!error && data) {
      const email = String((data as any).email || '').trim().toLowerCase();
      const parentEmail = String((data as any).parent_email || '').trim().toLowerCase();
      if (email.includes('@')) emails.add(email);
      if (parentEmail.includes('@')) emails.add(parentEmail);
    }
  } catch (err) {
    console.warn('[weekly-winners] profile email lookup failed:', err);
  }

  return [...emails];
}

/**
 * Records an admin action on the weekly draw. Best-effort: if the audit table
 * has not been created yet the action still succeeds.
 */
async function recordDrawAudit(entry: {
  action: string;
  winnerName?: string | null;
  weekStartDate?: string | null;
  userId?: string | null;
  notifySent?: boolean | null;
  actor?: string | null;
  details?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from('weekly_draw_audit').insert({
      action: entry.action,
      winner_name: entry.winnerName ?? null,
      week_start_date: entry.weekStartDate ?? null,
      user_id: entry.userId ?? null,
      notify_sent: entry.notifySent ?? null,
      actor: entry.actor ?? null,
      details: entry.details ?? null,
    });
    if (error && error.code !== '42P01') {
      console.warn('[weekly-winners] audit insert failed:', error.message);
    }
  } catch (err) {
    console.warn('[weekly-winners] audit insert threw:', err);
  }
}

function isMissingMonthlyTableError(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (!e) return false;
  return (
    e.code === '42P01' ||
    e.code === '42703' ||
    /monthly_public_winners/i.test(String(e.message || ''))
  );
}

function normalizeWeekDate(value: unknown): string | null {
  const text = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  return text;
}

export async function GET(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('weekly_winner_announcements')
      .select('id, winner_name, madrasah_name, week_start_date, created_at')
      .order('week_start_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json({
          winners: [],
          setupRequired: true,
          setupSqlPath: 'SETUP_WEEKLY_WINNER_ANNOUNCEMENTS.sql',
        });
      }
      throw error;
    }

    return NextResponse.json({ winners: data || [] });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const winnerName = String(body?.winnerName || body?.winner_name || '').trim();
    const madrasahName = String(body?.madrasahName || body?.madrasah_name || '').trim() || null;
    const weekStartDate = normalizeWeekDate(body?.weekStartDate ?? body?.week_start_date ?? body?.weekDate);

    if (!winnerName) {
      return NextResponse.json({ error: 'Winner name is required' }, { status: 400 });
    }
    if (!weekStartDate) {
      return NextResponse.json({ error: 'Week date is required (YYYY-MM-DD)' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('weekly_winner_announcements')
      .insert({
        winner_name: winnerName,
        madrasah_name: madrasahName,
        week_start_date: weekStartDate,
      })
      .select('id, winner_name, madrasah_name, week_start_date, created_at')
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          {
            error: 'Table weekly_winner_announcements is missing. Run SETUP_WEEKLY_WINNER_ANNOUNCEMENTS.sql in Supabase.',
            setupRequired: true,
          },
          { status: 503 }
        );
      }
      throw error;
    }

    // Optionally mirror the winner onto the Monthly winners page. A published
    // monthly winner linked to a learner also gets the tick on the leaderboard.
    let monthlyWinner: Record<string, unknown> | null = null;
    let monthlyError: string | null = null;

    if (body?.syncMonthly === true) {
      const userId = String(body?.userId || '').trim();
      const monthKey = weekStartDate.slice(0, 7);
      const validation = validateMonthlyWinnerInput({
        monthKey,
        firstName: String(body?.firstName || winnerName.split(/\s+/)[0] || '').trim(),
        ageBracket: body?.ageBracket as MonthlyWinnerAgeBracket,
        city: String(body?.city || '').trim(),
        parentGuardianConsent: true,
        isPublished: true,
        userId,
      });

      if (!validation.ok) {
        monthlyError = validation.error;
      } else {
        const monthly = validation.winner;
        try {
          const { data: existing } = await supabaseAdmin
            .from('monthly_public_winners')
            .select('id')
            .eq('user_id', userId)
            .eq('month_key', monthKey)
            .maybeSingle();

          if (existing?.id) {
            monthlyError = 'This learner is already a monthly winner for that month.';
          } else {
            const { data: created, error: monthlyInsertError } = await supabaseAdmin
              .from('monthly_public_winners')
              .insert({
                month_key: monthly.monthKey,
                first_name: monthly.firstName,
                age_bracket: monthly.ageBracket,
                city: monthly.city,
                user_id: monthly.userId ?? null,
                parent_guardian_consent: true,
                is_published: true,
              })
              .select('id, month_key, first_name, age_bracket, city, user_id, is_published')
              .single();

            if (monthlyInsertError) throw monthlyInsertError;
            monthlyWinner = created as Record<string, unknown>;
          }
        } catch (monthlyErr) {
          if (isMissingMonthlyTableError(monthlyErr)) {
            monthlyError =
              'Run the monthly winners migration (user_id column) before publishing to the Monthly winners page.';
          } else {
            monthlyError = monthlyErr instanceof Error ? monthlyErr.message : 'Could not add to Monthly winners.';
          }
        }
      }
    }

    // Optionally email the winner and their parent so the family is alerted.
    let notifyResult: { sent: boolean; recipients: string[]; error?: string } | null = null;

    if (body?.notifyWinner === true) {
      const userId = String(body?.userId || '').trim();
      if (!userId) {
        notifyResult = { sent: false, recipients: [], error: 'Link a learner to email the winner.' };
      } else {
        try {
          const recipients = await resolveWinnerEmails(userId);
          if (recipients.length === 0) {
            notifyResult = { sent: false, recipients: [], error: 'No email found for this learner.' };
          } else {
            const sent = await emailWinnerAnnouncement({
              to: recipients,
              winnerName,
              weekLabel: formatWeekLabel(weekStartDate),
              madrasahName,
            });
            notifyResult = { sent: sent.ok, recipients, error: sent.ok ? undefined : sent.error };
          }
        } catch (notifyErr) {
          notifyResult = {
            sent: false,
            recipients: [],
            error: notifyErr instanceof Error ? notifyErr.message : 'Winner email failed.',
          };
        }
      }
    }

    await recordDrawAudit({
      action: 'winner_added',
      winnerName,
      weekStartDate,
      userId: String(body?.userId || '').trim() || null,
      notifySent: notifyResult ? notifyResult.sent : null,
      actor: String(body?.actor || '').trim() || null,
      details: {
        madrasahName,
        monthlySynced: Boolean(monthlyWinner),
        monthlyError,
      },
    });

    return NextResponse.json({ winner: data, monthlyWinner, monthlyError, notifyResult });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'id is required' }, { status: 400 });
    }

    const { data: existing } = await supabaseAdmin
      .from('weekly_winner_announcements')
      .select('winner_name, week_start_date')
      .eq('id', id)
      .maybeSingle();

    const { error } = await supabaseAdmin.from('weekly_winner_announcements').delete().eq('id', id);
    if (error) throw error;

    await recordDrawAudit({
      action: 'winner_removed',
      winnerName: (existing as any)?.winner_name ?? null,
      weekStartDate: (existing as any)?.week_start_date ?? null,
      actor: String(searchParams.get('actor') || '').trim() || null,
    });

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
