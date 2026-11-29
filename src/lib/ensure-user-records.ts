import { supabaseAdmin } from '@/lib/supabase-admin';
import { normalizeFamilyEmail, normalizeUsername, parseAge } from '@/lib/family-accounts';

type PgError = { code?: string; message?: string } | null | undefined;

/**
 * PostgREST reports a column the table does not have as `42703` (Postgres
 * undefined_column) or, when its schema cache is stale/mismatched, `PGRST204`
 * ("Could not find the '<col>' column of '<table>'"). The app runs against
 * several schema revisions, so both must be treated as "drop the column and
 * retry" rather than a hard failure.
 */
function missingColumnName(err: PgError): string | null {
  const message = String(err?.message || '');
  const match =
    message.match(/Could not find the '([^']+)' column/i) ||
    message.match(/column "([^"]+)" does not exist/i);
  return match ? match[1] : null;
}

function isMissingColumnError(err: PgError): boolean {
  if (!err) return false;
  return err.code === '42703' || err.code === 'PGRST204' || missingColumnName(err) !== null;
}

/** Runs a write, retrying without any column the target table does not have. */
async function writeSkippingUnknownColumns(
  write: (payload: Record<string, unknown>) => PromiseLike<{ error: PgError }>,
  payload: Record<string, unknown>
): Promise<{ error: PgError }> {
  const next = { ...payload };
  for (let attempt = 0; attempt < 16; attempt++) {
    const { error } = await write(next);
    if (!error) return { error: null };
    const column = missingColumnName(error);
    if (!isMissingColumnError(error) || !column || !(column in next)) return { error };
    delete next[column];
  }
  return { error: { message: 'Write failed: too many unknown columns.' } };
}

function isPlaceholderName(name: string | null | undefined): boolean {
  if (!name) return true;
  const trimmed = name.trim();
  if (!trimmed) return true;
  if (/^learner\b/i.test(trimmed)) return true;
  if (/^user[-_][a-z0-9]+$/i.test(trimmed)) return true;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
}

export function pickContactNumberFromMetadata(meta: Record<string, unknown> | null | undefined): string {
  const candidates = [
    meta?.contactNumber,
    meta?.contact_number,
    meta?.contactnumber,
    meta?.phone,
    meta?.phone_number,
    meta?.mobile,
    meta?.mobile_number,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (trimmed) return trimmed;
    }
  }

  return '';
}

export type EnsureUserRecordsResult = {
  ok: boolean;
  userId: string;
  createdUser: boolean;
  createdPoints: boolean;
  error?: string;
};

/**
 * Server-side: guarantee public.users + users_points rows exist for a signed-up auth user.
 * Required before awarding points or showing on the leaderboard.
 */
export async function ensureUserRecords(userId: string): Promise<EnsureUserRecordsResult> {
  const uid = String(userId || '').trim();
  if (!uid) {
    return { ok: false, userId: '', createdUser: false, createdPoints: false, error: 'Missing user id.' };
  }

  // Fast path for quiz submit and other hot paths: skip auth.admin lookup when rows exist.
  {
    const [userProbe, pointsProbe] = await Promise.all([
      supabaseAdmin
        .from('users')
        .select('*')
        .eq('uid', uid)
        .maybeSingle(),
      supabaseAdmin.from('users_points').select('user_id').eq('user_id', uid).maybeSingle(),
    ]);
    if (
      !userProbe.error &&
      !pointsProbe.error &&
      userProbe.data?.uid &&
      pointsProbe.data?.user_id
    ) {
      return { ok: true, userId: uid, createdUser: false, createdPoints: false };
    }
  }

  let authName = '';
  let authEmail = '';
  let metaAge: number | null = null;
  let metaUsername = '';
  let metaFamilyEmail = '';
  let metaCity = '';
  let metaContactNumber = '';
  try {
    const { data: authData, error: authErr } = await supabaseAdmin.auth.admin.getUserById(uid);
    if (authErr) {
      console.warn('[ensureUserRecords] auth lookup failed:', authErr.message);
    } else {
      const meta = (authData.user?.user_metadata as Record<string, unknown>) || {};
      authName = String(meta.name || meta.full_name || meta.fullName || '').trim();
      authEmail = String(authData.user?.email || '').trim();
      metaAge = parseAge(meta.age);
      metaUsername = normalizeUsername(String(meta.username || ''));
      metaFamilyEmail = normalizeFamilyEmail(String(meta.family_email || meta.familyEmail || authEmail || ''));
      metaCity = String(meta.city || meta.town || meta.location || '').trim();
      metaContactNumber = pickContactNumberFromMetadata(meta as Record<string, unknown> | undefined);
    }
  } catch (err: any) {
    console.warn('[ensureUserRecords] auth lookup threw:', err?.message || err);
  }

  const fallbackName = authName || (authEmail.includes('@') ? authEmail.split('@')[0] : `Learner-${uid.slice(0, 8)}`);
  const fallbackEmail = authEmail || `user-${uid.slice(0, 8)}@local`;
  const fallbackFamilyEmail = metaFamilyEmail || normalizeFamilyEmail(fallbackEmail);
  const fallbackAge = metaAge ?? 10;
  const today = new Date().toISOString().slice(0, 10);

  let existingUser: Record<string, unknown> | null = null;
  {
    const full = await supabaseAdmin
      .from('users')
      .select('*')
      .eq('uid', uid)
      .maybeSingle();

    if (full.error?.code === '42703') {
      const basic = await supabaseAdmin
        .from('users')
        .select('uid, name, email, age, points, weeklypoints, monthlypoints')
        .eq('uid', uid)
        .maybeSingle();
      if (basic.error) {
        return { ok: false, userId: uid, createdUser: false, createdPoints: false, error: basic.error.message };
      }
      existingUser = (basic.data as Record<string, unknown> | null) || null;
    } else if (full.error) {
      return { ok: false, userId: uid, createdUser: false, createdPoints: false, error: full.error.message };
    } else {
      existingUser = (full.data as Record<string, unknown> | null) || null;
    }
  }

  let createdUser = false;
  if (!existingUser?.uid) {
    const insertPayload: Record<string, unknown> = {
      uid,
      role: 'kid',
      name: fallbackName,
      age: fallbackAge,
      email: fallbackEmail,
      family_email: fallbackFamilyEmail,
      madrasahname: '',
      points: 0,
      weeklypoints: 0,
      monthlypoints: 0,
      level: 'Beginner',
    };
    if (metaUsername) insertPayload.username = metaUsername;
    if (metaCity) insertPayload.city = metaCity;
    if (metaContactNumber) {
      insertPayload.contact_number = metaContactNumber;
      insertPayload.contactnumber = metaContactNumber;
      insertPayload.contactNumber = metaContactNumber;
    }

    const { error: insertUserErr } = await writeSkippingUnknownColumns(
      (payload) => supabaseAdmin.from('users').upsert(payload, { onConflict: 'uid' }),
      insertPayload
    );

    if (insertUserErr) {
      console.error('[ensureUserRecords] users insert failed:', insertUserErr.message);
      return { ok: false, userId: uid, createdUser: false, createdPoints: false, error: insertUserErr.message };
    }
    createdUser = true;
  } else {
    const patch: Record<string, unknown> = {};
    if (isPlaceholderName(String(existingUser.name || '')) && !isPlaceholderName(fallbackName)) {
      patch.name = fallbackName;
    }
    const existingEmail = String(existingUser.email || '').trim().toLowerCase();
    const nextEmail = String(fallbackEmail || '').trim().toLowerCase();
    const isPlaceholderEmail =
      !existingEmail ||
      existingEmail.endsWith('@local') ||
      /^user-[0-9a-f]{8}@/i.test(existingEmail);
    if (nextEmail && isPlaceholderEmail && nextEmail !== existingEmail) {
      patch.email = fallbackEmail;
    }
    if (!existingUser.family_email && fallbackFamilyEmail) {
      patch.family_email = fallbackFamilyEmail;
    }
    if (!existingUser.username && metaUsername) {
      patch.username = metaUsername;
    }
    if (metaContactNumber) {
      patch.contact_number = metaContactNumber;
      patch.contactnumber = metaContactNumber;
      patch.contactNumber = metaContactNumber;
    }
    // Never clobber an existing age; only fill when missing and metadata has age.
    const existingAge = existingUser.age as number | null | undefined;
    if ((existingAge == null || existingAge === 0) && metaAge != null) {
      patch.age = metaAge;
    }
    if (Object.keys(patch).length > 0) {
      const { error: patchErr } = await writeSkippingUnknownColumns(
        (payload) => supabaseAdmin.from('users').update(payload).eq('uid', uid),
        patch
      );
      if (patchErr) {
        console.warn('[ensureUserRecords] users update failed:', patchErr.message);
      }
    }
  }

  const { data: existingPoints, error: readPointsErr } = await supabaseAdmin
    .from('users_points')
    .select('user_id')
    .eq('user_id', uid)
    .maybeSingle();

  if (readPointsErr) {
    return { ok: false, userId: uid, createdUser, createdPoints: false, error: readPointsErr.message };
  }

  let createdPoints = false;
  if (!existingPoints?.user_id) {
    // Seed from users snapshot so a late users_points create cannot wipe earned totals.
    const seedTotal = Math.max(0, Number(existingUser?.points ?? 0) || 0);
    const seedWeekly = Math.max(0, Number(existingUser?.weeklypoints ?? 0) || 0);
    const seedMonthly = Math.max(0, Number(existingUser?.monthlypoints ?? 0) || 0);
    const seedBadges = Math.floor(seedTotal / 100);
    const seedLevel = 1 + Math.floor(seedBadges / 5);

    const { error: insertPointsErr } = await supabaseAdmin.from('users_points').upsert(
      {
        user_id: uid,
        total_points: seedTotal,
        weekly_points: seedWeekly,
        monthly_points: seedMonthly,
        today_points: 0,
        badges: seedBadges,
        level: seedLevel,
        last_earned_date: today,
      },
      { onConflict: 'user_id' }
    );

    if (insertPointsErr) {
      console.error('[ensureUserRecords] users_points insert failed:', insertPointsErr.message);
      return { ok: false, userId: uid, createdUser, createdPoints: false, error: insertPointsErr.message };
    }
    createdPoints = true;
  }

  return { ok: true, userId: uid, createdUser, createdPoints };
}
