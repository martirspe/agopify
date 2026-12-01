import { registerDecorator, ValidationOptions } from 'class-validator';
import { BadRequestException } from '@nestjs/common';

// Local blocklist: no password or password-derived value is sent to a third party.
const COMMON = new Set(['passwordpassword', 'password123456789', '123456789012345', '12345678901234567890', 'qwertyuiopasdfgh', 'contraseñacontraseña', 'administrador123', 'agopify123456789']);

export function passwordPolicyError(value: unknown): string | null {
  if (typeof value !== 'string' || [...value].length < 15) return 'Usa al menos 15 caracteres.';
  if ([...value].length > 128) return 'Usa un máximo de 128 caracteres.';
  const normalized = value.normalize('NFKC').toLowerCase().replace(/\s/g, '');
  if (!normalized || COMMON.has(normalized) || /^(.)\1+$/u.test(normalized) || /^(password|contraseña|agopify|admin)[\d!@#$]*$/.test(normalized)) {
    return 'Esta contraseña es demasiado común. Elige una frase larga y única.';
  }
  return null;
}

export function assertPasswordPolicy(value: string): void {
  const error = passwordPolicyError(value);
  if (error) throw new BadRequestException(error);
}

export function AccountPassword(): PropertyDecorator {
  return (target, property) => registerDecorator({
    name: 'accountPassword', target: target.constructor, propertyName: String(property),
    validator: { validate: (value: unknown) => !passwordPolicyError(value), defaultMessage: (args) => passwordPolicyError(args?.value) ?? 'Revisa tu contraseña.' },
  });
}

/** bcrypt consumes at most 72 UTF-8 bytes, regardless of JavaScript string length. */
export function PasswordByteLimit(
  options?: ValidationOptions,
): PropertyDecorator {
  return (target, property) =>
    registerDecorator({
      name: 'passwordByteLimit',
      target: target.constructor,
      propertyName: String(property),
      options,
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= 72,
        defaultMessage: () =>
          'La contraseña es demasiado larga. Usa hasta 72 bytes.',
      },
    });
}
