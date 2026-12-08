export function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Environment variable ${name} is missing (see .env.example).`);
  }
  return value;
}

export interface ServerConfig {
  appDatabaseUrl: string;
  host: string;
  port: number;
  /** Sends the session cookie only over HTTPS. Off for local development. */
  secureCookies: boolean;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    appDatabaseUrl: requireEnv('APP_DATABASE_URL'),
    host: env.HOST ?? '127.0.0.1',
    port: Number(env.PORT ?? 3000),
    secureCookies: env.NODE_ENV === 'production',
  };
}
