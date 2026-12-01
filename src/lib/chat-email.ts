// Must be an address on a domain verified in Resend. Resend's shared
// `onboarding@resend.dev` sender only delivers to the account owner, so real
// signups bounce with a 422 unless a verified domain is used.
const DEFAULT_FROM = 'Kids Zone <noreply@imediaconnect.co.uk>';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || 'https://islamic-kids-platform.vercel.app';
}

const PRIMARY_CHAT_ADMIN_EMAIL = 'huzaify786@gmail.com';

function getAdminEmails(): string[] {
  const raw =
    process.env.CHAT_ADMIN_EMAIL ||
    process.env.ADMIN_NOTIFICATION_EMAIL ||
    PRIMARY_CHAT_ADMIN_EMAIL;
  const emails = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@'));

  if (!emails.includes(PRIMARY_CHAT_ADMIN_EMAIL)) {
    emails.unshift(PRIMARY_CHAT_ADMIN_EMAIL);
  }

  return [...new Set(emails)];
}

function getFromAddress(): string {
  return process.env.CHAT_EMAIL_FROM || process.env.RESEND_FROM || DEFAULT_FROM;
}

async function sendViaResend(payload: {
  to: string[];
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[chat-email] RESEND_API_KEY not configured');
    return { ok: false, error: 'Email not configured' };
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from: getFromAddress(),
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      ...(payload.replyTo ? { reply_to: payload.replyTo } : {}),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[chat-email] Resend error:', errorText);
    return { ok: false, error: errorText };
  }

  return { ok: true };
}

export async function emailAdminChatStarted(input: {
  displayName: string;
  email: string;
  conversationId: string;
  isLoggedIn?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const admins = getAdminEmails();
  if (admins.length === 0) {
    return { ok: false, error: 'No admin email configured' };
  }

  const appUrl = getAppUrl();
  const adminChatUrl = `${appUrl}/admin/chat`;
  const safeName = escapeHtml(input.displayName);
  const safeEmail = escapeHtml(input.email);
  const userType = input.isLoggedIn ? 'Signed-in user' : 'Guest';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #6d28d9;">New Kids Zone chat started</h2>
      <p>Someone just opened a chat on Kids Zone.</p>
      <p><strong>Name:</strong> ${safeName}</p>
      <p><strong>Email:</strong> <a href="mailto:${safeEmail}">${safeEmail}</a></p>
      <p><strong>Type:</strong> ${userType}</p>
      <p><strong>Time:</strong> ${new Date().toLocaleString()}</p>
      <p style="margin-top: 24px;">
        <a href="${adminChatUrl}" style="background: #7c3aed; color: #fff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">
          Open Admin Chat
        </a>
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 24px;">
        You will get another email when they send their first message.
      </p>
    </div>
  `;

  return sendViaResend({
    to: admins,
    subject: `New chat started — ${input.displayName}`,
    html,
    replyTo: input.email,
  });
}

export async function emailAdminNewChatMessage(input: {
  displayName: string;
  email: string;
  message: string;
  conversationId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const admins = getAdminEmails();
  if (admins.length === 0) {
    return { ok: false, error: 'No admin email configured' };
  }

  const appUrl = getAppUrl();
  const adminChatUrl = `${appUrl}/admin/chat`;
  const safeName = escapeHtml(input.displayName);
  const safeEmail = escapeHtml(input.email);
  const safeMessage = escapeHtml(input.message);

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #6d28d9;">New Kids Zone chat message</h2>
      <p><strong>From:</strong> ${safeName}</p>
      <p><strong>Email:</strong> <a href="mailto:${safeEmail}">${safeEmail}</a></p>
      <p><strong>Time:</strong> ${new Date().toLocaleString()}</p>
      <hr />
      <h3>Message</h3>
      <div style="background: #f5f3ff; padding: 16px; border-radius: 8px; white-space: pre-wrap; border-left: 4px solid #7c3aed;">${safeMessage}</div>
      <p style="margin-top: 24px;">
        <a href="${adminChatUrl}" style="background: #7c3aed; color: #fff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">
          Reply in Admin Chat
        </a>
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 24px;">
        Conversation ID: ${escapeHtml(input.conversationId)}
      </p>
    </div>
  `;

  return sendViaResend({
    to: admins,
    subject: `New chat from ${input.displayName}`,
    html,
    replyTo: input.email,
  });
}

export async function emailUserChatReply(input: {
  displayName: string;
  email: string;
  message: string;
}): Promise<{ ok: boolean; error?: string }> {
  const to = input.email.trim().toLowerCase();
  if (!to.includes('@')) {
    return { ok: false, error: 'Invalid user email' };
  }

  const appUrl = getAppUrl();
  const chatUrl = `${appUrl}/chat`;
  const safeName = escapeHtml(input.displayName);
  const safeMessage = escapeHtml(input.message);

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #6d28d9;">Reply from Kids Zone</h2>
      <p>Hi ${safeName},</p>
      <p>The Kids Zone team replied to your chat:</p>
      <div style="background: #f5f3ff; padding: 16px; border-radius: 8px; white-space: pre-wrap; border-left: 4px solid #7c3aed;">${safeMessage}</div>
      <p style="margin-top: 24px;">
        <a href="${chatUrl}" style="background: #7c3aed; color: #fff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">
          Open Chat
        </a>
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 24px;">
        You can also reply on the website chat popup on any page.
      </p>
    </div>
  `;

  return sendViaResend({
    to: [to],
    subject: 'Kids Zone replied to your message',
    html,
  });
}

/**
 * Emails the 6-digit code that must be entered before a new account is created.
 * The code is never stored in the email body anywhere else, and expires quickly.
 */
export async function emailSignupVerificationCode(input: {
  to: string;
  code: string;
  learnerNames?: string[];
  expiresInMinutes?: number;
}): Promise<{ ok: boolean; error?: string }> {
  const to = input.to.trim().toLowerCase();
  if (!to.includes('@')) {
    return { ok: false, error: 'Invalid email' };
  }

  const safeCode = escapeHtml(String(input.code || '').trim());
  const names = (input.learnerNames || []).map((n) => n.trim()).filter(Boolean);
  const namesLine = names.length
    ? `<p style="color: #374151; line-height: 1.6;">Account${
        names.length > 1 ? 's' : ''
      } for <strong>${names.map(escapeHtml).join(', ')}</strong>.</p>`
    : '';
  const minutes = input.expiresInMinutes ?? 15;

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto;">
      <h2 style="color: #0369a1;">Confirm your email</h2>
      <p style="color: #374151; line-height: 1.6;">Assalamu Alaikum, please enter this code to finish creating your account.</p>
      ${namesLine}
      <p style="margin: 20px 0;">
        <span style="display: inline-block; font-size: 32px; letter-spacing: 8px; font-weight: bold; color: #0f172a; background: #f1f5f9; padding: 16px 24px; border-radius: 12px;">${safeCode}</span>
      </p>
      <p style="color: #374151; line-height: 1.6;">This code expires in ${minutes} minutes. If you did not sign up, you can ignore this email.</p>
    </div>
  `;

  return sendViaResend({
    to: [to],
    subject: `Your Kids Zone code: ${input.code}`,
    html,
  });
}

/**
 * Post-signup guide: how to use Kids Zone, the activities kids can take part
 * in, and how winners are chosen.
 */
export async function emailWelcomeSignup(input: {
  to: string;
  learnerNames?: string[];
  appUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const to = input.to.trim().toLowerCase();
  if (!to.includes('@')) {
    return { ok: false, error: 'Invalid email' };
  }

  const appUrl = (input.appUrl || getAppUrl()).replace(/\/+$/, '');
  const names = (input.learnerNames || []).map((n) => n.trim()).filter(Boolean);
  const namesLine = names.length
    ? `<p style="color: #374151; line-height: 1.6;">Account${
        names.length > 1 ? 's' : ''
      } created for <strong>${names.map(escapeHtml).join(', ')}</strong>.</p>`
    : '';

  const textLink = (path: string, label: string) =>
    `<p style="margin: 8px 0 0;"><a href="${appUrl}${path}" style="color: #0369a1; font-weight: 600; text-decoration: none;">${label} &rarr;</a></p>`;

  const listStyle = 'color: #374151; line-height: 1.8; margin: 0; padding-left: 20px;';
  const headingStyle = 'color: #0f172a; margin: 26px 0 8px; font-size: 16px;';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937;">
      <h2 style="color: #0369a1; margin-bottom: 4px;">Welcome to Kids Zone</h2>
      <p style="color: #374151; line-height: 1.6;">Assalamu Alaikum, and thank you for signing up. Here is everything you need to get started.</p>
      ${namesLine}

      <h3 style="${headingStyle}">How to use Kids Zone</h3>
      <ol style="${listStyle}">
        <li>Sign in any time with your family email and password.</li>
        <li>Start on the Home dashboard, or open the Menu to browse everything.</li>
        <li>Take part in activities to earn up to <strong>200 points a day</strong>.</li>
        <li>Points build your rank, unlock more avatars and enter the prize draws.</li>
        <li>Parents can follow progress on the Parent Progress page.</li>
      </ol>
      ${textLink('/guide', 'See exactly how to earn 200 points a day')}

      <h3 style="${headingStyle}">Activities kids can take part in</h3>
      <ul style="${listStyle}">
        <li><strong>Quizzes:</strong> Daily Quiz, Audio Quiz, and the Quran Stories &amp; Fiqh Quiz Challenge.</li>
        <li><strong>Games:</strong> learning games and memory challenges.</li>
        <li><strong>Qur'an &amp; learning:</strong> Learn a Surah, Quran Listening (200+ reciters), Duas &amp; the 99 Names, Hifz, Seerah, Stories, Daily Hadith, Arabic words and the Islamic Calendar.</li>
        <li><strong>Create:</strong> colouring and drawing, the Islamic Story Writer, and the Recording Studio (Qur'an, nasheeds and stories).</li>
        <li><strong>Good deeds:</strong> Salah tracker, Fitness Challenge, Durood &amp; Dhikr Pledge, and Kids Sadaqah for charity.</li>
        <li><strong>Rewards:</strong> spin the wheel, customise your avatar, and spend points in the Voucher Shop.</li>
      </ul>
      ${textLink('/activities-menu', 'Browse all activities')}

      <h3 style="${headingStyle}">How winners are chosen</h3>
      <ul style="${listStyle}">
        <li><strong>Leaderboard:</strong> the more points a learner earns, the higher they climb.</li>
        <li><strong>Weekly prize draw:</strong> earn more than 150 points in a week to be entered into that week's draw.</li>
        <li><strong>Weekly stars:</strong> being active on 2, 4 or 6 days in a week earns 1, 2 or 3 stars.</li>
        <li><strong>Monthly star:</strong> reach 1,000 points in a month.</li>
        <li><strong>Quarterly prize draw:</strong> collect at least 10 stars in a quarter to be entered, and every extra star gives you more entries.</li>
      </ul>
      ${textLink('/leaderboard', 'See the leaderboard')}

      <p style="margin: 26px 0;">
        <a href="${appUrl}" style="background: #0369a1; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; display: inline-block; font-weight: 600;">Open Kids Zone</a>
      </p>
      <p style="color: #6b7280; font-size: 13px; line-height: 1.5;">
        We also send a friendly reminder email when a learner has been quiet for a couple of days.
        You can change how often, or stop them completely, on the Reminders page.
      </p>
    </div>
  `;

  return sendViaResend({
    to: [to],
    subject: 'Welcome to Kids Zone — your guide to activities and prizes',
    html,
  });
}

const DEFAULT_SIGNUP_NOTIFY_EMAIL = 'imediac786@gmail.com';

function getSignupNotifyEmails(): string[] {
  const raw = process.env.SIGNUP_NOTIFY_EMAIL || DEFAULT_SIGNUP_NOTIFY_EMAIL;
  return [
    ...new Set(
      raw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@'))
    ),
  ];
}

/**
 * Internal heads-up sent to the team whenever a new learner (or family)
 * finishes signup, so new accounts can be greeted and monitored.
 */
export async function emailAdminNewSignup(input: {
  mode: 'single' | 'family';
  familyEmail: string;
  learners: { name: string; username: string }[];
}): Promise<{ ok: boolean; error?: string }> {
  const admins = getSignupNotifyEmails();
  if (admins.length === 0) {
    return { ok: false, error: 'No signup notification email configured' };
  }

  const appUrl = getAppUrl();
  const safeEmail = escapeHtml(input.familyEmail);
  const heading = input.mode === 'family' ? 'New family signup' : 'New signup';
  const rows = input.learners
    .map((l) => `<li><strong>${escapeHtml(l.name)}</strong> — ${escapeHtml(l.username)}</li>`)
    .join('');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
      <h2 style="color: #0f766e;">${heading} on Kids Zone</h2>
      <p><strong>Email:</strong> <a href="mailto:${safeEmail}">${safeEmail}</a></p>
      <p><strong>Learner${input.learners.length > 1 ? 's' : ''}:</strong></p>
      <ul style="color: #374151; line-height: 1.8; margin: 0; padding-left: 20px;">${rows}</ul>
      <p><strong>Time:</strong> ${new Date().toLocaleString()}</p>
      <p style="margin-top: 24px;">
        <a href="${appUrl}" style="background: #0f766e; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; display: inline-block; font-weight: 600;">Open Kids Zone</a>
      </p>
    </div>
  `;

  return sendViaResend({
    to: admins,
    subject: `${heading} — ${input.learners.map((l) => l.name).join(', ') || input.familyEmail}`,
    html,
    replyTo: input.familyEmail,
  });
}

/**
 * Congratulates a weekly winner and their parent. Sent after an admin
 * confirms the winner in the Weekly Winners admin page. The learner is
 * pointed to their profile to see the certificate they have been awarded.
 */
export async function emailWinnerAnnouncement(input: {
  to: string[];
  winnerName: string;
  weekLabel?: string;
  madrasahName?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const recipients = [...new Set(input.to.map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@')))];
  if (recipients.length === 0) {
    return { ok: false, error: 'No winner email available' };
  }

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || getAppUrl()).replace(/\/+$/, '');
  const certificateUrl = `${appUrl}/profile`;
  const leaderboardUrl = `${appUrl}/leaderboard`;
  const safeName = escapeHtml(input.winnerName);
  const weekLine = input.weekLabel ? `<p style="color: #374151;">Week of <strong>${escapeHtml(input.weekLabel)}</strong></p>` : '';
  const madrasahLine = input.madrasahName?.trim()
    ? `<p style="color: #374151;">Madrasah: <strong>${escapeHtml(input.madrasahName.trim())}</strong></p>`
    : '';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; color: #1f2937;">
      <h2 style="color: #b45309;">🏆 Congratulations ${safeName}!</h2>
      <p style="color: #374151; line-height: 1.6;">
        You are a winner of the week on Kids Zone. Well done for taking part and earning your place in the draw.
      </p>
      ${weekLine}
      ${madrasahLine}
      <p style="color: #374151; line-height: 1.6;">
        Your certificate has been added to your profile. Keep learning to earn more stars and enter the next draw.
      </p>
      <p style="margin: 24px 0;">
        <a href="${certificateUrl}" style="background: #b45309; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; display: inline-block; font-weight: 600;">View my certificate</a>
      </p>
      <p style="color: #374151; line-height: 1.6;">
        See how winners are chosen and check the board: <a href="${leaderboardUrl}" style="color: #0369a1;">${leaderboardUrl}</a>
      </p>
      <p style="color: #6b7280; font-size: 13px; margin-top: 24px;">— The Kids Zone team</p>
    </div>
  `;

  return sendViaResend({
    to: recipients,
    subject: `🏆 Congratulations — you are a Kids Zone winner of the week!`,
    html,
  });
}
