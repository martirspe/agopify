import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuthService } from './auth.service';
import { GoogleAuthService } from './google-auth.service';
import { hashAuthToken } from './auth-actions.service';

describe('Google identity boundary', () => {
  const config = new ConfigService({ GOOGLE_CLIENT_ID: 'synthetic.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'synthetic', GOOGLE_REDIRECT_URI: 'https://app.example.test/api/v1/auth/google/callback', JWT_ACCESS_SECRET: 's'.repeat(32) });
  const state = 'b'.repeat(96);
  const action = { id: 'action-1', purpose: 'google', expiresAt: new Date(Date.now() + 600000), consumedAt: null, userId: null, context: null };
  const prisma = { authAction: { create: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn() }, user: { findUnique: jest.fn(), update: jest.fn() } };
  const auth = { register: jest.fn(), issueTokens: jest.fn() };
  const service = new GoogleAuthService(prisma as unknown as PrismaService, auth as unknown as AuthService, config);
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.authAction.findUnique.mockResolvedValue(action);
    prisma.authAction.updateMany.mockResolvedValue({ count: 1 });
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());
  const provider = (verified = true) => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'synthetic-provider-token' }) });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ sub: 'google-user-1', email: 'account@example.test', email_verified: verified }) });
  };
  it('uses PKCE and stores only hashed state', async () => {
    const result = await service.start({});
    const url = new URL(result.url);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.has('code_verifier')).toBe(false);
    expect(prisma.authAction.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tokenHash: hashAuthToken(result.state) }) }));
  });
  it('rejects a mismatching browser state before contacting Google', async () => {
    await expect(service.callback('code', state, 'c'.repeat(96))).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects reused and expired state before exchanging a code', async () => {
    prisma.authAction.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.callback('code', state, state)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('never auto-links an existing email account', async () => {
    provider();
    prisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'existing-user' });
    await expect(service.callback('code', state, state)).resolves.toEqual({ linkRequired: true });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(auth.issueTokens).not.toHaveBeenCalled();
  });
  it('rejects an unverified Google identity', async () => {
    provider(false);
    await expect(service.callback('code', state, state)).rejects.toThrow();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
