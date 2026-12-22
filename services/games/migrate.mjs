/**
 * Runs `schema.sql` on the database, as Vercel's build step (`npm run build`): the tables exist
 * before the function that needs them, and every deploy brings them up to date.
 */
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set: connect the Neon database to this project');
const sql = neon(url);
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
// Neon's driver runs one statement at a time.
const statements = schema
  .replace(/--.*$/gm, '')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean);
for (const statement of statements) await sql.query(statement);
console.log(`game store: ${statements.length} statements run`);
