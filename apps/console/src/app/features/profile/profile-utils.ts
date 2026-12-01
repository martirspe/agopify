export type PasswordStrength = {
  /** 0 empty, 1 weak, 2 fair, 3 good, 4 strong. */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
};

const LABELS = ['', 'Débil', 'Aceptable', 'Buena', 'Fuerte'] as const;

/** Length guidance only; the API also rejects locally blocked common passwords. */
export function passwordStrength(password: string): PasswordStrength {
  if (!password) return { score: 0, label: LABELS[0] };
  const length = [...password].length;
  const repeated = /^(.)\1+$/u.test(password.trim());
  const score = repeated || length < 15 ? 1 : length < 20 ? 2 : length < 28 ? 3 : 4;
  return { score, label: LABELS[score] };
}

/** Up to two initials for the avatar, from the name or else the email. */
export function initialsOf(fullName: string | null | undefined, email: string): string {
  const words = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return email.slice(0, 2).toUpperCase();
}
