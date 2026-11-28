import { decryptSecret, encryptSecret } from '../payments/credentials-cipher';

/** Re-encrypts a token payload once; a target-key payload is already migrated. */
export function rotateTikTokCiphertext(
  payload: string,
  sourceKey: Buffer,
  targetKey: Buffer,
): { payload: string; changed: boolean } {
  try {
    decryptSecret(targetKey, payload);
    return { payload, changed: false };
  } catch {
    try {
      return {
        payload: encryptSecret(targetKey, decryptSecret(sourceKey, payload)),
        changed: true,
      };
    } catch {
      throw new Error(
        'TikTok token cannot be decrypted with either configured key',
      );
    }
  }
}
