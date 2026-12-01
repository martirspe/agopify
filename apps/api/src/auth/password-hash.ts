import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import * as bcrypt from 'bcryptjs';

// Fixed, versioned parameters avoid trusting work factors read from stored hashes.
const PREFIX = 'scrypt-v1';
const derive = (password: string, salt: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error); else resolve(key);
    });
  });

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(32).toString('hex');
  return `${PREFIX}$${salt}$${(await derive(password, salt)).toString('hex')}`;
}

/** Existing bcrypt hashes remain usable, including accounts that are also operators. */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash.startsWith(`${PREFIX}$`)) return bcrypt.compare(password, hash);
  const [, salt, key] = hash.split('$');
  if (!/^[a-f0-9]{64}$/.test(salt ?? '') || !/^[a-f0-9]{128}$/.test(key ?? '')) return false;
  return timingSafeEqual(await derive(password, salt), Buffer.from(key, 'hex'));
}
