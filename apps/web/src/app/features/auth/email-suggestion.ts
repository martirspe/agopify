const EMAIL_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'yaho.com': 'yahoo.com',
};

/** Suggest only known misspellings; never change the account address without an explicit choice. */
export function suggestAuthEmail(value: string): string | null {
  const [local, domain, extra] = value.trim().toLowerCase().split('@');
  return local && domain && !extra && EMAIL_TYPOS[domain]
    ? `${local}@${EMAIL_TYPOS[domain]}`
    : null;
}
