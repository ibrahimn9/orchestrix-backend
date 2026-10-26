export type InviteLanguage = 'en' | 'fr' | 'ar';

interface InviteEmailParams {
  storeName: string;
  inviterName: string;
  inviteUrl: string;
  language?: InviteLanguage;
}

const copy: Record<InviteLanguage, (p: InviteEmailParams) => { subject: string; intro: string; button: string; note: string }> = {
  en: (p) => ({
    subject: `${p.inviterName} invited you to join ${p.storeName} on Orfaro`,
    intro: `${p.inviterName} invited you to help manage ${p.storeName} on Orfaro: confirm orders, reply to customers and follow deliveries.`,
    button: 'Accept invitation',
    note: 'This invitation expires in 7 days. If you were not expecting it, you can ignore this email.',
  }),
  fr: (p) => ({
    subject: `${p.inviterName} vous invite à rejoindre ${p.storeName} sur Orfaro`,
    intro: `${p.inviterName} vous invite à gérer ${p.storeName} sur Orfaro : confirmer les commandes, répondre aux clients et suivre les livraisons.`,
    button: "Accepter l'invitation",
    note: "Cette invitation expire dans 7 jours. Si vous ne l'attendiez pas, ignorez cet e-mail.",
  }),
  ar: (p) => ({
    subject: `${p.inviterName} يدعوك للانضمام إلى ${p.storeName} على Orfaro`,
    intro: `${p.inviterName} يدعوك للمساعدة في إدارة ${p.storeName} على Orfaro: تأكيد الطلبات، الرد على الزبائن ومتابعة التوصيل.`,
    button: 'قبول الدعوة',
    note: 'تنتهي صلاحية هذه الدعوة خلال 7 أيام. إذا لم تكن تنتظرها، يمكنك تجاهل هذا البريد.',
  }),
};

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function invitationEmail(params: InviteEmailParams) {
  const lang = params.language ?? 'fr';
  const c = copy[lang](params);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const html = `<!doctype html>
<html dir="${dir}" lang="${lang}">
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">
      <p style="margin:0 0 24px;font-size:20px;font-weight:bold">Orfaro</p>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.6">${escape(c.intro)}</p>
      <a href="${escape(params.inviteUrl)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;font-size:14px">${escape(c.button)}</a>
      <p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#71717a">${escape(c.note)}<br><span style="word-break:break-all">${escape(params.inviteUrl)}</span></p>
    </div>
  </body>
</html>`;
  const text = `${c.intro}\n\n${c.button}: ${params.inviteUrl}\n\n${c.note}`;
  return { subject: c.subject, html, text };
}
