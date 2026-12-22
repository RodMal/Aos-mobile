# The game store

One Vercel function in front of a Neon Postgres database that keeps finished games for training the computer opponent. Why and how the games are used: `docs/NPC-LEARNING.md`.

- `src/handler.ts`: the service. `src/record.ts`: what it accepts. `api/games.ts`: the Vercel entry point.
- `schema.sql`: the tables; safe to run again. `migrate.mjs` runs it on every deploy.
- `games.test.ts`: runs with `pnpm test`, against a local Postgres.

The versions in `package.json` here are what Vercel installs; keep them equal to the ones in the root `package.json`, which the tests use.

## Settings (in Vercel, never in the repository)

| Name                | What it is                                                                    |
| ------------------- | ----------------------------------------------------------------------------- |
| `DATABASE_URL`      | Set by the Neon integration                                                   |
| `GAMES_READ_SECRET` | A long random text; whoever holds it can download the games                   |
| `RATE_SALT`         | A long random text; keys the hash of internet addresses                       |
| `ALLOWED_ORIGINS`   | Optional; sites that may send games, by commas (default the GitHub Pages app) |

## The Vercel project

Project `aos-games`, connected to the Neon database for production only. It is not linked to the GitHub repository, so pushes here do not deploy: after a change to this folder is merged, deploy these files again (with the Vercel connector, or `vercel deploy --prod` in this folder). Each deploy first runs `schema.sql` (`migrate.mjs`), so the tables are always up to date.

The live app sends games because `.github/workflows/deploy.yml` builds it with `VITE_GAMES_URL` (owner, 2026-12-22: "Turn it on"). Without it, as in local builds and tests, nothing is sent and players are not asked.

Behind a proxy (a Claude Code cloud session), run `pnpm games:fetch` with `NODE_USE_ENV_PROXY=1`, or Node does not find the service.
