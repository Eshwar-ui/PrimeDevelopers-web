/**
 * The two emails an enquiry sends: one to the visitor, one to the sales team.
 * They share a look, built by `page` and `aboutCard` below.
 *
 * The visitor's:
 *
 * Built the way order-confirmation emails are: one message ("we have it"), the
 * thing they asked about as a card, what happens next, and one button.
 *
 * Tables and inline styles because Outlook and Gmail drop most other CSS. The
 * text version says the same, for readers that show no HTML.
 *
 * It goes to whatever address was typed into a public form, so it never
 * repeats the visitor's message back: that would let anyone send their own
 * words to a stranger from the company's address. The name is cut to a plain
 * first name for the same reason.
 */

export interface EnquiryEmailInput {
  name: string;
  /** The live site, e.g. https://theprimedeveloper.com. Pictures and links hang off it. */
  siteUrl: string;
  /** What they asked about. Without it the email is the general one. */
  about?: {
    /** "Unit 101" */
    title: string;
    /** "Building 1, Centro Plaza" */
    place?: string;
    address?: string;
    /** "1,296 sq ft" */
    size?: string;
    /** The unit's own wording and colour on the website. */
    status?: { label: string; color: string };
    /** Its page on the site, from the root: "/properties/…". */
    path: string;
    photo?: string;
  };
  contact: { phone: string; whatsapp?: string; email: string };
  socials?: Array<{ label: string; href: string }>;
}

const BLUE = '#0073A4';
const INK = '#2F2F2F';
const SOFT = '#5F6468';
const LINE = '#E3E6E8';
const HEAD = "Rubik,'Helvetica Neue',Arial,sans-serif";
const BODY = "Arimo,'Helvetica Neue',Arial,sans-serif";

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "Ravi" from "Ravi Kumar"; empty when what was typed is not a plain name. */
export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return /^[\p{L}\p{M}'’-]{2,24}$/u.test(first) ? first : '';
}

const digits = (phone: string) => phone.replace(/[^\d+]/g, '');

/** The thing asked about: picture, status, name, place and size. */
function aboutCard(about: NonNullable<EnquiryEmailInput['about']>, link: string): string {
  return `
          <tr><td class="pad" style="padding:0 40px 28px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:14px;border-collapse:separate">
              <tr>
                ${
                  about.photo
                    ? `<td width="38%" valign="top" style="padding:14px 0 14px 14px"><a href="${esc(link)}"><img src="${esc(about.photo)}" alt="${esc(about.title)}" width="190" style="display:block;width:100%;max-width:190px;height:auto;border:0;border-radius:10px"></a></td>`
                    : ''
                }
                <td valign="middle" style="padding:18px;font-family:${BODY};font-size:15px;line-height:1.5;color:${SOFT}">
                  ${
                    about.status
                      ? `<span style="display:inline-block;background:${esc(about.status.color)};color:#202020;border-radius:99px;padding:4px 12px;font-size:12px;font-weight:bold">${esc(about.status.label)}</span>`
                      : ''
                  }
                  <div style="font-family:${HEAD};font-size:22px;line-height:1.25;font-weight:bold;color:${INK};padding:8px 0 4px">${esc(about.title)}</div>
                  ${about.place ? `<div style="color:${INK}">${esc(about.place)}</div>` : ''}
                  ${about.address ? `<div>${esc(about.address)}</div>` : ''}
                  ${about.size ? `<div style="padding-top:8px;color:${INK};font-weight:bold">${esc(about.size)}</div>` : ''}
                </td>
              </tr>
            </table>
          </td></tr>`;
}

/** The page every one of these emails sits on. `rows` and `footer` are ready-made HTML. */
function page(input: { subject: string; preheader: string; site: string; heading: string[]; intro: string; rows: string; footer: string }): string {
  const { subject, preheader, site, heading, intro, rows, footer } = input;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(subject)}</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Arimo:wght@400;700&family=Rubik:wght@500;700&display=swap');
@media (max-width:600px){.pad{padding-left:20px!important;padding-right:20px!important}.outer{padding:0!important}.box{border-radius:0!important}.h1{font-size:26px!important}}
</style>
</head>
<body style="margin:0;padding:0;background:#EEEEEE">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEEEEE">
  <tr><td class="outer" align="center" style="padding:32px 12px">
    <table role="presentation" class="box" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:18px;overflow:hidden">
          <tr><td class="pad" style="padding:29px 40px"><a href="${esc(site)}"><img src="${esc(site)}/email/prime-logo.png" alt="Prime Developer" width="160" height="40" style="display:block;border:0;font-family:${HEAD};font-size:20px;font-weight:bold;color:${INK}"></a></td></tr>
          <tr><td class="pad" style="background:${BLUE};padding:34px 40px">
            <h1 class="h1" style="margin:0;font-family:${HEAD};font-size:32px;line-height:1.2;font-weight:bold;color:#FFFFFF">${heading.map(esc).join('<br>')}</h1>
            <p style="margin:12px 0 0;font-family:${BODY};font-size:16px;line-height:1.5;color:#FFFFFF">${esc(intro)}</p>
          </td></tr>
${rows}
          <tr><td class="pad" align="center" style="background:#202020;padding:26px 40px;font-family:${BODY};font-size:13px;line-height:1.6;color:#C9CDD0">
            ${footer}
          </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

export function enquiryEmail({ name, siteUrl, about, contact, socials = [] }: EnquiryEmailInput) {
  const site = siteUrl.replace(/\/+$/, '');
  const first = firstName(name);
  const hello = first ? `Thanks, ${first}.` : 'Thank you.';
  const subject = about
    ? `We have your enquiry: ${[about.title, about.place].filter(Boolean).join(', ')}`
    : 'We have your enquiry';
  const preheader = 'Our team will contact you about it. You can also call or reply to this email.';
  const link = about ? site + about.path : `${site}/properties`;
  const button = about ? `View ${about.title}` : 'See available properties';
  const intro = about
    ? `Your enquiry about ${about.title} has reached our team.`
    : 'Your enquiry has reached our team.';
  const steps: Array<[string, string]> = [
    ['Enquiry received', 'Our sales team has your details.'],
    ['We contact you', 'Someone from the team will call or email to talk through price, terms and availability.'],
    ['Visit the space', 'If it suits you, we arrange a time for you to see it.'],
  ];

  const text = [
    `${hello} ${intro}`,
    '',
    ...(about
      ? [about.title, about.place, about.address, about.size, about.status?.label].filter((l): l is string => Boolean(l)).concat('')
      : []),
    'What happens next',
    ...steps.map(([title, body], i) => `${i + 1}. ${title}. ${body}`),
    '',
    `${button}: ${link}`,
    '',
    `Call us: ${contact.phone}`,
    ...(contact.whatsapp ? [`WhatsApp: ${contact.whatsapp}`] : []),
    `Email: reply to this message or write to ${contact.email}`,
    '',
    'Prime Developers',
    '',
    `You received this email because an enquiry was sent with this address on ${site.replace(/^https?:\/\//, '')}. If that was not you, you can ignore it.`,
  ].join('\n');

  const card = about ? aboutCard(about, link) : '';

  const stepRows = steps
    .map(
      ([title, body], i) => `
              <tr>
                <td width="44" valign="top" style="padding:0 0 18px"><div style="width:30px;height:30px;border-radius:99px;background:${i === 0 ? BLUE : '#E6F1F6'};color:${i === 0 ? '#FFFFFF' : BLUE};font-family:${HEAD};font-size:14px;line-height:30px;font-weight:bold;text-align:center">${i === 0 ? '&#10003;' : i + 1}</div></td>
                <td valign="top" style="padding:3px 0 18px;font-family:${BODY};font-size:15px;line-height:1.5;color:${SOFT}"><strong style="font-family:${HEAD};color:${INK}">${title}</strong><br>${body}</td>
              </tr>`,
    )
    .join('');

  const contactLinks = [
    `<a href="tel:${esc(digits(contact.phone))}" style="color:${BLUE};text-decoration:none;font-weight:bold">Call ${esc(contact.phone)}</a>`,
    ...(contact.whatsapp ? [`<a href="${esc(contact.whatsapp)}" style="color:${BLUE};text-decoration:none;font-weight:bold">WhatsApp</a>`] : []),
    `<a href="mailto:${esc(contact.email)}" style="color:${BLUE};text-decoration:none;font-weight:bold">Email</a>`,
  ].join(`<span style="color:${LINE}">&nbsp;&nbsp;|&nbsp;&nbsp;</span>`);

  const html = page({
    subject,
    preheader,
    site,
    heading: [hello, 'We have your enquiry.'],
    intro,
    rows: `          <tr><td style="font-size:0;line-height:0;height:32px">&nbsp;</td></tr>${card}
          <tr><td class="pad" style="padding:0 40px 10px">
            <h2 style="margin:0 0 18px;font-family:${HEAD};font-size:19px;line-height:1.3;font-weight:bold;color:${INK}">What happens next</h2>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${stepRows}
            </table>
          </td></tr>
          <tr><td class="pad" style="padding:0 40px 32px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:${BLUE};border-radius:99px"><a href="${esc(link)}" style="display:block;padding:16px 24px;font-family:${HEAD};font-size:16px;font-weight:bold;color:#FFFFFF;text-decoration:none">${esc(button)}</a></td></tr></table>
          </td></tr>
          <tr><td class="pad" align="center" style="border-top:1px solid ${LINE};padding:24px 40px;font-family:${BODY};font-size:15px;line-height:1.8;color:${SOFT}">Need an answer sooner?<br>${contactLinks}</td></tr>`,
    footer: `${socials.map((s) => `<a href="${esc(s.href)}" style="color:#FFFFFF;text-decoration:none;font-weight:bold">${esc(s.label)}</a>`).join('&nbsp;&nbsp;&nbsp;&nbsp;')}
            <p style="margin:${socials.length ? '14px' : '0'} 0 0">You received this email because an enquiry was sent with this address on ${esc(site.replace(/^https?:\/\//, ''))}. If that was not you, you can ignore it.</p>`,
  });

  return { subject, text, html };
}

export interface StaffEmailInput {
  siteUrl: string;
  subject: string;
  /** "New enquiry" or "Brochure request". */
  kind: string;
  lead: { name: string; email: string; phone?: string | null; message?: string | null };
  about?: EnquiryEmailInput['about'];
  /** Everything else known about it, label then value. */
  details: Array<[string, string]>;
  /** Something the team has to do, such as send the brochure themselves. */
  note?: string;
  /** Where the lead is answered. */
  adminLink?: string | null;
  /** The whole email in plain words, for readers that show no HTML. */
  text: string;
}

/**
 * The sales team's email: who it is, how to reach them, what they asked about
 * and what they wrote. Unlike the visitor's it repeats everything typed, since
 * it only ever goes to our own inboxes.
 */
export function staffEnquiryEmail({ siteUrl, subject, kind, lead, about, details, note, adminLink, text }: StaffEmailInput) {
  const site = siteUrl.replace(/\/+$/, '');
  const phone = lead.phone?.trim();
  const message = lead.message?.trim();
  const button = (href: string, label: string, filled: boolean) =>
    `<td align="center"${phone ? ' width="48%"' : ''} style="${filled ? `background:${BLUE}` : `border:1px solid ${BLUE}`};border-radius:99px"><a href="${esc(href)}" style="display:block;padding:14px 12px;font-family:${HEAD};font-size:15px;font-weight:bold;color:${filled ? '#FFFFFF' : BLUE};text-decoration:none">${esc(label)}</a></td>`;
  const contactButtons = [
    ...(phone ? [button(`tel:${digits(phone)}`, 'Call', true)] : []),
    button(`mailto:${encodeURIComponent(lead.email).replace('%40', '@')}`, 'Reply by email', !phone),
  ].join('<td width="12" style="font-size:0">&nbsp;</td>');
  const rows: Array<[string, string]> = [['Name', lead.name], ...(phone ? [['Phone', phone] as [string, string]] : []), ['Email', lead.email], ...details];

  const html = page({
    subject,
    preheader: [lead.name, about?.title, message].filter(Boolean).join(' · ').slice(0, 140),
    site,
    heading: [kind],
    intro: `${lead.name}${about ? `, about ${[about.title, about.place].filter(Boolean).join(', ')}` : ''}`,
    rows: `          <tr><td style="font-size:0;line-height:0;height:32px">&nbsp;</td></tr>${
      note
        ? `
          <tr><td class="pad" style="padding:0 40px 24px"><div style="border-left:4px solid #FCA42E;background:#FFF6E8;padding:14px 16px;font-family:${BODY};font-size:15px;line-height:1.5;color:${INK}">${esc(note)}</div></td></tr>`
        : ''
    }
          <tr><td class="pad" style="padding:0 40px 24px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows
              .map(
                ([label, value]) => `
              <tr>
                <td width="120" valign="top" style="padding:9px 12px 9px 0;border-bottom:1px solid ${LINE};font-family:${BODY};font-size:14px;line-height:1.5;color:${SOFT}">${esc(label)}</td>
                <td valign="top" style="padding:9px 0;border-bottom:1px solid ${LINE};font-family:${BODY};font-size:15px;line-height:1.5;color:${INK};font-weight:bold;word-break:break-word">${esc(value)}</td>
              </tr>`,
              )
              .join('')}
            </table>
          </td></tr>${
            message
              ? `
          <tr><td class="pad" style="padding:0 40px 24px">
            <h2 style="margin:0 0 8px;font-family:${HEAD};font-size:17px;line-height:1.3;font-weight:bold;color:${INK}">Their message</h2>
            <div style="background:#F5F7F8;border-radius:10px;padding:16px;font-family:${BODY};font-size:15px;line-height:1.6;color:${INK};word-break:break-word">${esc(message).replace(/\r?\n/g, '<br>')}</div>
          </td></tr>`
              : ''
          }${about ? aboutCard(about, site + about.path) : ''}
          <tr><td class="pad" style="padding:0 40px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${contactButtons}</tr></table></td></tr>
          <tr><td class="pad" align="center" style="padding:0 40px 30px;font-family:${BODY};font-size:15px;line-height:1.6;color:${SOFT}">${
            adminLink ? `<a href="${esc(adminLink)}" style="color:${BLUE};font-weight:bold;text-decoration:none">Open this enquiry in Prime Tracker</a>` : 'It is in the admin, under Leads.'
          }</td></tr>`,
    footer: `<p style="margin:0">Sent by the enquiry form on ${esc(site.replace(/^https?:\/\//, ''))}. Replying to this email answers the customer directly.</p>`,
  });

  return { subject, text, html };
}
