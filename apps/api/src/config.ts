/** Settings from the environment. Nothing secret is kept in the repo: the database URL comes from `DATABASE_URL`. */
export interface Config {
  readonly databaseUrl: string;
  readonly port: number;
  /** Browser origins allowed to call the API (e.g. the Angular dev server). Empty: same origin only. */
  readonly corsOrigins: readonly string[];
}

export function readConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const databaseUrl = env['DATABASE_URL']?.trim() ?? '';
  if (databaseUrl === '') throw new Error('DATABASE_URL is not set (see README: Running the API).');
  const port = Number(env['PORT'] ?? '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(`PORT must be 1-65535, got "${env['PORT']}".`);
  const corsOrigins = (env['MEJA_CORS_ORIGINS'] ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o !== '');
  for (const o of corsOrigins)
    if (!/^https?:\/\/[^/\s]+$/.test(o))
      throw new Error(`MEJA_CORS_ORIGINS: "${o}" is not an origin like http://localhost:4200.`);
  return { databaseUrl, port, corsOrigins };
}
