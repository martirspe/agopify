import * as bcrypt from 'bcryptjs';
import { hashPassword, verifyPassword } from './password-hash';
import { passwordPolicyError } from './password-policy';

describe('Account password hashing and policy', () => {
  it('supports long Unicode phrases without bcrypt truncation and salts each hash', async () => {
    const password = 'Una frase única con árboles 🌳 '.repeat(3);
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    expect(first).not.toBe(second);
    expect(await verifyPassword(password, first)).toBe(true);
    expect(await verifyPassword(password.slice(0, -1), first)).toBe(false);
    expect(first).not.toContain(password);
  });
  it('keeps legacy bcrypt credentials valid', async () => {
    const hash = await bcrypt.hash('legacy-password', 4);
    expect(await verifyPassword('legacy-password', hash)).toBe(true);
    expect(await verifyPassword('wrong-password', hash)).toBe(false);
  });
  it('rejects short, common and excessive passwords without composition requirements', () => {
    expect(passwordPolicyError('short')).toContain('15');
    expect(passwordPolicyError('password123456789')).toContain('común');
    expect(passwordPolicyError('x'.repeat(129))).toContain('128');
    expect(passwordPolicyError('la luna alumbra mi jardín')).toBeNull();
    expect(passwordPolicyError('🌳'.repeat(15) + ' flores')).toBeNull();
  });
});
