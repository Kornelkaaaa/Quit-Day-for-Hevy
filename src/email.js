// Optional reminders by email, sent through Brevo's web API (Render's free plan blocks ordinary mail ports).
import { randomBytes } from 'node:crypto';
import { seal, unseal } from './store.js';
const API = process.env.BREVO_URL || 'https://api.brevo.com';
const DAILY_LIMIT = 250; // the free plan allows 300
const sender = () => process.env.CONTACT_EMAIL;
export const emailReady = () => Boolean(process.env.BREVO_API_KEY && sender()?.includes('@'));
export const validEmail = a => typeof a === 'string' && a.length <= 200 && /^[^\s@<>"',;:\\()[\]]+@[^\s@<>"',;:\\()[\]]+\.[a-z]{2,}$/i.test(a);
export const newAddress = (address, rest) => ({ sealed: seal(address), key: randomBytes(24).toString('base64url'), confirmed: false, ...rest });

let day = '', used = 0;
const html = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export async function sendEmail(record, { subject, text, button, link, stop }) {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) { day = today; used = 0; }
  if (used >= DAILY_LIMIT) return 'failed';
  used++;
  const footer = stop ? `<p style="font-size:13px;color:#4C5673">You asked Quit Day for one email per break. <a href="${html(stop)}">Stop these emails</a></p>` : '<p style="font-size:13px;color:#4C5673">If you didn’t ask for this, ignore it and you’ll get nothing more.</p>';
  try {
    const res = await fetch(`${API}/v3/smtp/email`, { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ sender: { name: 'Quit Day', email: sender() }, to: [{ email: unseal(record.sealed) }], subject,
        htmlContent: `<div style="font:17px/1.5 Arial,sans-serif;color:#1B2340;max-width:480px"><h1 style="font-size:26px">${html(subject)}</h1><p>${html(text)}</p><p><a href="${html(link)}" style="background:#1B2340;color:#fff;padding:12px 18px;border-radius:4px;text-decoration:none">${html(button)}</a></p>${footer}</div>`,
        textContent: `${text}\n\n${button}: ${link}${stop ? `\n\nStop these emails: ${stop}` : ''}`,
        ...(stop && { headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }) }) });
    if (res.ok) return 'sent';
    console.warn('email service answered', res.status); return 'failed';
  } catch (e) { console.warn('email failed:', e.message); return 'failed'; }
}
