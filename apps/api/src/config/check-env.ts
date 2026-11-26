import 'reflect-metadata';
import { validateEnv } from './env.validation';

try {
  validateEnv(process.env);
  process.stdout.write('API environment configuration is valid.\n');
} catch (error) {
  process.stderr.write(
    `API environment configuration is invalid: ${error instanceof Error ? error.message : 'unknown error'}\n`,
  );
  process.exitCode = 1;
}
