import { registerDecorator, ValidationOptions } from 'class-validator';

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
