import { afterEach, describe, expect, it } from 'vitest';
import { clearPendingRegistration, readPendingRegistration, savePendingRegistration } from './pending-registration';

afterEach(() => clearPendingRegistration());
describe('pending registration', () => {
  const pending = () => ({
    registration: { fullName: 'Test Owner', businessName: 'Test Business', email: 'owner@example.test', acceptTerms: true },
    challengeId: 'a'.repeat(96), resendAt: Date.now() + 60000,
    expiresAt: Date.now() + 600000, discardAt: Date.now() + 86400000,
  });
  it('restores details and the challenge across navigation without storing the code', () => {
    const value = pending();
    savePendingRegistration(value);
    expect(readPendingRegistration()).toEqual(value);
    clearPendingRegistration();
    expect(readPendingRegistration()).toBeNull();
  });
  it('keeps details when the code expires, but discards an old registration', () => {
    const value = pending(); value.expiresAt = Date.now() - 1;
    savePendingRegistration(value);
    expect(readPendingRegistration()?.registration).toEqual(value.registration);
    value.discardAt = Date.now() - 1;
    savePendingRegistration(value);
    expect(readPendingRegistration()).toBeNull();
  });
  it('ignores corrupt storage', () => {
    sessionStorage.setItem('agopify.pendingRegistration', '{');
    expect(readPendingRegistration()).toBeNull();
  });
});
