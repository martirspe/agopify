/** Email-safe presentation shared by account, order and store messages. */
export const emailEscape = (value: string | null | undefined): string =>
  (value ?? '').replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export function emailButton(label: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0"><tr><td bgcolor="#0B0D12" style="border-radius:10px"><a href="${emailEscape(url)}" style="display:inline-block;padding:14px 22px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none">${emailEscape(label)}</a></td></tr></table>`;
}

export function emailLayout(brand: string, eyebrow: string, title: string, content: string, footer: string, preheader: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${emailEscape(title)}</title></head><body style="margin:0;padding:0;background:#F7F8FA;color:#0B0D12;font-family:Arial,Helvetica,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${emailEscape(preheader)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e5e8ee;border-radius:16px"><tr><td style="padding:28px 32px 22px;background:#0B0D12;border-radius:16px 16px 0 0"><strong style="color:#CCFF00;font-size:20px;letter-spacing:-.4px">${emailEscape(brand)}</strong></td></tr><tr><td style="padding:32px"><p style="margin:0 0 12px;color:#586174;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase">${emailEscape(eyebrow)}</p><h1 style="margin:0 0 22px;font-size:27px;line-height:1.25;letter-spacing:-.5px">${emailEscape(title)}</h1><div style="font-size:15px;line-height:1.65">${content}</div></td></tr><tr><td style="padding:22px 32px;border-top:1px solid #e5e8ee;color:#586174;font-size:12px;line-height:1.6">${footer}</td></tr></table></td></tr></table></body></html>`;
}
