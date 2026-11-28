import { PrismaClient } from '@prisma/client';
import { parseCredentialsKey } from '../payments/credentials-cipher';
import { rotateTikTokCiphertext } from './tiktok-key-rotation';

async function main() {
  const reverse = process.argv[2] === '--reverse';
  const check = process.argv[2] === '--check';
  if (
    !['', '--reverse', '--check'].includes(process.argv[2] ?? '') ||
    process.argv.length > (reverse || check ? 3 : 2)
  )
    throw new Error('Unsupported argument');
  const oldKey = parseCredentialsKey(process.env.PAYMENT_CREDENTIALS_KEY);
  const newKey = parseCredentialsKey(process.env.TIKTOK_CREDENTIALS_KEY);
  if (!oldKey || !newKey || oldKey.equals(newKey)) {
    throw new Error(
      'Distinct valid PAYMENT_CREDENTIALS_KEY and TIKTOK_CREDENTIALS_KEY are required',
    );
  }
  const source = reverse ? newKey : oldKey;
  const target = reverse ? oldKey : newKey;
  const prisma = new PrismaClient();
  try {
    if (check) {
      const rows = await prisma.liveIntegration.findMany({
        where: { credentialsEncrypted: { not: null } },
        select: { credentialsEncrypted: true },
      });
      const pending = rows.filter(
        (row) =>
          rotateTikTokCiphertext(row.credentialsEncrypted!, source, target)
            .changed,
      ).length;
      if (pending)
        throw new Error(
          `${pending} TikTok credential records require re-encryption`,
        );
      process.stdout.write('TikTok credential key check passed.\n');
      return;
    }
    const count = await prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<
          Array<{ tenantId: string; credentialsEncrypted: string }>
        >`
        SELECT "tenantId", "credentialsEncrypted" FROM "LiveIntegration"
        WHERE "credentialsEncrypted" IS NOT NULL FOR UPDATE
      `;
        let changed = 0;
        for (const row of rows) {
          const rotated = rotateTikTokCiphertext(
            row.credentialsEncrypted,
            source,
            target,
          );
          if (!rotated.changed) continue;
          await tx.liveIntegration.update({
            where: { tenantId: row.tenantId },
            data: { credentialsEncrypted: rotated.payload },
          });
          changed++;
        }
        return changed;
      },
      { timeout: 120000 },
    );
    process.stdout.write(`TikTok credential records re-encrypted: ${count}.\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(() => {
  process.stderr.write(
    'TikTok key rotation or check failed; no credential values were logged. Any rotation transaction was rolled back.\n',
  );
  process.exitCode = 1;
});
