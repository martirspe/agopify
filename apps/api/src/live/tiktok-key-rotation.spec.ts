import { decryptSecret, encryptSecret } from '../payments/credentials-cipher';
import { rotateTikTokCiphertext } from './tiktok-key-rotation';

describe('TikTok credential key rotation', () => {
  const payment = Buffer.alloc(32, 1);
  const tiktok = Buffer.alloc(32, 2);
  const token = '{"access_token":"synthetic-token"}';

  it('re-encrypts old tokens, then leaves migrated tokens untouched', () => {
    const migrated = rotateTikTokCiphertext(
      encryptSecret(payment, token),
      payment,
      tiktok,
    );
    expect(migrated.changed).toBe(true);
    expect(decryptSecret(tiktok, migrated.payload)).toBe(token);
    expect(rotateTikTokCiphertext(migrated.payload, payment, tiktok)).toEqual({
      ...migrated,
      changed: false,
    });
  });

  it('fails closed when neither key decrypts the payload', () => {
    expect(() =>
      rotateTikTokCiphertext(
        encryptSecret(Buffer.alloc(32, 3), token),
        payment,
        tiktok,
      ),
    ).toThrow('TikTok token cannot be decrypted with either configured key');
  });
});
