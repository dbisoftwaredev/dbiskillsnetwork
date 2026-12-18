import { BRAND_NAME } from '../brand';
const htmlEntities: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => htmlEntities[character]);
}

export function platformAdminInvitationEmail(firstName: string, role: 'DBI_ADMIN' | 'SUPER_ADMIN' | 'SPONSOR_REPORTER', setupUrl: string) {
  const roleLabel = role === 'SUPER_ADMIN' ? 'Super Admin' : role === 'SPONSOR_REPORTER' ? 'Sponsor Reporter (Read-only)' : 'DBI Admin';
  const name = escapeHtml(firstName);
  const link = escapeHtml(setupUrl);
  const subject = 'Your invitation to DBI Platform Admin';
  const textContent = [
    `${BRAND_NAME} | DBI Platform Admin`,
    '',
    'Hello ' + firstName + ',',
    `The Digital Bridge Institute has invited you to join ${BRAND_NAME} Platform Admin.`,
    'Your role: ' + roleLabel,
    '',
    'Accept your invitation and create a password: ' + setupUrl,
    'The link expires in one hour and can be used once. At sign-in, we’ll email you a verification code.',
    '',
    'If the link has expired, ask your DBI administrator to resend it. If you weren’t expecting this invitation, you can ignore this email.',
  ].join('\n');
  const htmlContent = `
<div style="margin:0;background:#F2F5FA;padding:24px 12px;font-family:Arial,sans-serif;color:#10263B">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dbe3ed;border-radius:12px">
    <tr><td style="padding:22px 28px;background:#10263B;color:#F2F5FA;border-radius:12px 12px 0 0">
      <p style="margin:0 0 5px;font-size:20px;font-weight:bold">${escapeHtml(BRAND_NAME)}</p>
      <p style="margin:0;color:#64DCD1;font-size:14px">DBI Platform Admin</p>
    </td></tr>
    <tr><td style="padding:26px 28px;font-size:16px;line-height:1.55">
      <h1 style="margin:0 0 16px;font-size:26px;line-height:1.2">You’re invited to Platform Admin</h1>
      <p style="margin:0 0 12px">Hello ${name},</p>
      <p style="margin:0 0 16px">The Digital Bridge Institute has invited you to join the ${escapeHtml(BRAND_NAME)} administration team.</p>
      <p style="margin:0 0 20px;padding:10px 14px;background:#F2F5FA;border-left:4px solid #128F8A"><strong>Your role</strong> · ${roleLabel}</p>
      <table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background:#10263B;border-radius:6px">
        <a href="${link}" style="display:inline-block;padding:13px 20px;color:#F2F5FA;font-weight:bold;text-decoration:none">Accept invitation</a>
      </td></tr></table>
      <p style="margin:18px 0 12px">The link expires in <strong>one hour</strong> and can be used once. You’ll create a password, then receive an email verification code each time you sign in.</p>
      <p style="margin:0 0 12px;font-size:14px">If the button doesn’t open, <a href="${link}" style="color:#10263B;text-decoration:underline">use this setup link</a>.</p>
      <p style="margin:0;font-size:14px">If the link expires, ask your DBI administrator to resend it. If you weren’t expecting the invitation, you can ignore this email.</p>
    </td></tr>
  </table>
</div>`;
  return { subject, textContent, htmlContent };
}
