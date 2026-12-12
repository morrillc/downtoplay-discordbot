# AGENTS.md

Guidance for coding agents working in this repository.

## Project Overview

DownToPlay is a Discord bot built with TypeScript, `discord.js` (v14), and Prisma ORM (v7) with SQLite (`@prisma/adapter-better-sqlite3`).

## Key Structure

- `src/index.ts` — Bot entry point, gateway intents, and event registration
- `src/deploy-commands.ts` — Registers `/dtp` slash commands via Discord REST API
- `src/commands/dtp.ts` — `/dtp` subcommands (`own`, `want`, `remove`, `list`, `game`/`who`, `top`) and autocomplete
- `src/events/` — Discord event handlers (`ready.ts`, `interactionCreate.ts`, `presenceUpdate.ts`)
- `src/lib/prisma.ts` — Singleton `PrismaClient` configured with `PrismaBetterSqlite3`
- `prisma/schema.prisma` — Database models (`User`, `Game`, `UserGame`)
- `prisma.config.ts` — Prisma 7 CLI/datasource config

## Conventions & Gotchas

- **Prisma 7 setup**:
  - Do not add `url` to `datasource db` in `prisma/schema.prisma`; the connection URL is configured in `prisma.config.ts` using `env("DATABASE_URL")`.
  - Import generated types and `PrismaClient` from `../generated/prisma/client` (via `src/lib/prisma.ts`), not `@prisma/client`.
  - `src/generated/` is gitignored and generated via `npm run db:generate` (or `npm run build`).
- **SQLite queries**:
  - Do not pass `mode: "insensitive"` to Prisma string filters (`contains`); SQLite does not support it and is case-insensitive for ASCII by default.
  - Keep autocomplete queries bounded with `take: 25` (Discord's max choice limit).
- **Discord.js**:
  - Prefer `interaction.guild.members.cache` over `members.fetch()` for routine guild member ID checks.
  - `GuildMembers` and `GuildPresences` privileged intents are required for `presenceUpdate` and member cache lookups.

## Verification

- After schema changes: `npm run db:push` and `npm run db:generate`
- Before finishing code changes: `npm run build` (`prisma generate && tsc`)

## Agent Skills

- `.agents/skills/` (and other tool-specific skill folders) are gitignored. If Prisma skills are not present locally, you can install Prisma's official skills with `npx skills add prisma/skills` (for SQLite work, the relevant skills are `prisma-orm-setup`, `prisma-client-api`, `prisma-cli`, and `prisma-driver-adapter-implementation`).
