import { requireEnv } from '../config.ts';
import { migrate } from './migrate.ts';

const applied = await migrate(
  requireEnv('DATABASE_URL'),
  requireEnv('APP_DATABASE_URL'),
  process.env.AUDIT_DATABASE_URL,
);
console.log(applied.length > 0 ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
