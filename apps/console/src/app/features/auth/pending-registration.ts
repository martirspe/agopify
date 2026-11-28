type PendingRegistration = {
  registration: { fullName: string; businessName: string; email: string; acceptTerms: boolean };
  challengeId: string;
  resendAt: number;
  expiresAt: number;
  discardAt: number;
};
const KEY = 'agopify.pendingRegistration';

export function clearPendingRegistration(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* Storage may be disabled. */ }
}

export function savePendingRegistration(pending: PendingRegistration): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(pending)); } catch { /* Registration works without storage. */ }
}

export function readPendingRegistration(): PendingRegistration | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (!value || typeof value !== 'object') return null;
    const p = value as Partial<PendingRegistration>;
    const r = p.registration;
    if (!r || typeof r.fullName !== 'string' || typeof r.businessName !== 'string' ||
        typeof r.email !== 'string' || r.acceptTerms !== true ||
        typeof p.challengeId !== 'string' || !/^[a-f0-9]{96}$/.test(p.challengeId) ||
        typeof p.resendAt !== 'number' || !Number.isFinite(p.resendAt) ||
        typeof p.expiresAt !== 'number' || !Number.isFinite(p.expiresAt) ||
        typeof p.discardAt !== 'number' || p.discardAt <= Date.now() ||
        p.discardAt > Date.now() + 24 * 60 * 60 * 1000) {
      clearPendingRegistration();
      return null;
    }
    return p as PendingRegistration;
  } catch {
    clearPendingRegistration();
    return null;
  }
}
