/** The Vercel function: settings from the environment around `handle`. */
import { neon } from '@neondatabase/serverless';
import { handle, type Settings } from '../src/handler.js';

let settings: Settings | undefined;

function fromEnvironment(): Settings {
  const need = (name: string): string => {
    const value = process.env[name];
    if (!value) throw new Error(`${name} is not set`);
    return value;
  };
  const sql = neon(need('DATABASE_URL'));
  return {
    query: (text, params) => sql.query(text, params),
    readSecret: need('GAMES_READ_SECRET'),
    rateSalt: need('RATE_SALT'),
    origins: (process.env.ALLOWED_ORIGINS ?? 'https://rodmal.github.io').split(','),
  };
}

export default {
  fetch: (request: Request): Promise<Response> => handle(request, (settings ??= fromEnvironment())),
};
