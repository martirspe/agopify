import { ConfigService } from '@nestjs/config';
import { ForbiddenException } from '@nestjs/common';
import type { FastifyRequest, FastifyReply } from 'fastify';
import { AuthBrowser } from './auth-browser';

describe('Browser refresh boundary', () => {
  const browser = new AuthBrowser(new ConfigService({ NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example.test' }));
  const token = 'a'.repeat(96);
  const request = (origin?: string, marker = true) => ({ headers: { origin, cookie: `agopify_refresh=${token}`, ...(marker ? { 'x-requested-with': 'AgopifyConsole' } : {}) } }) as FastifyRequest;
  it('requires exact Origin even for same-site sibling domains and unmarked requests', () => {
    for (const origin of [undefined, 'https://other.example.test', 'https://app.example.test.evil.test', 'null']) {
      expect(() => browser.refreshToken(request(origin))).toThrow(ForbiddenException);
      expect(() => browser.refreshToken(request(origin, false))).toThrow(ForbiddenException);
    }
    expect(browser.refreshToken(request('https://app.example.test'))).toBe(token);
  });
  it('uses a host-only HttpOnly Secure SameSite cookie, never a domain cookie', () => {
    const header = jest.fn();
    browser.setRefresh({ header, getHeader: () => undefined } as unknown as FastifyReply, token);
    const value = header.mock.calls.find(([name]) => name === 'set-cookie')[1][0] as string;
    expect(value).toContain('HttpOnly; SameSite=Lax;');
    expect(value).toContain('; Secure');
    expect(value).toContain('Path=/api/v1');
    expect(value).not.toContain('Domain=');
  });
});
