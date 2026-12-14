# DownToPlay

A Discord bot that helps friends track which games they **own** and which games they actively **want to play**, making it easy to discover mutual interest and coordinate game nights.

## Features

- **Own vs. Want Tracking**: Separate what's sitting in your library (`/dtp own`) from what you actually feel like playing (`/dtp want`).
- **IGDB Game Lookup**: Prevents typos and duplicates by matching new games against [IGDB](https://www.igdb.com/) when they aren't in the database yet.
- **Match Announcements**: Automatically notifies the channel when you add a game that friends in your server already own or want to play.
- **Passive Library Detection**: Automatically records games as owned (with a `lastPlayedAt` timestamp) when Discord detects you playing them, keeping Discord Application IDs and IGDB IDs in sync.
- **Login Match Alerts**: Sends a private DM when you come online (with a 6-hour cooldown) showing which online friends share games on your want-to-play list.
- **Server Leaderboard**: See the most wanted games across your server (`/dtp top`).

## Commands

| Command | Description |
| :--- | :--- |
| `/dtp own <game>` | Mark a game as owned in your library |
| `/dtp want <game>` | Add a game to your want-to-play list |
| `/dtp remove <game>` | Remove a game from your lists |
| `/dtp list [user]` | View your game profile (or another user's), grouped into Ready to Play, Wants to Play, and Owns |
| `/dtp game <game>` | See who in the server owns or wants to play a specific game |
| `/dtp top` | View the top 10 most wanted games in the server |

## Tech Stack

- **Runtime**: Node.js + TypeScript
- **Bot Framework**: `discord.js` (v14)
- **Database**: SQLite via Prisma ORM (v7) with `@prisma/adapter-better-sqlite3`

## Setup

### 1. Prerequisites

- Node.js (v20.19+ / v22+ / v26+)
- A Discord Bot Application from the [Discord Developer Portal](https://discord.com/developers/applications) with:
  - **Presence Intent** and **Server Members Intent** enabled under **Bot → Privileged Gateway Intents**
  - Invited to your server with `bot` and `applications.commands` scopes
- A Twitch Developer Application from the [Twitch Developer Console](https://dev.twitch.tv/console/apps) (`Client ID` and `Client Secret`) for IGDB API access

### 2. Install & Configure

```bash
npm install
cp .env.example .env
```

Edit `.env` with your Discord and IGDB/Twitch credentials:

```env
DISCORD_TOKEN=your-bot-token-here
DISCORD_CLIENT_ID=your-application-client-id-here
DISCORD_GUILD_ID=your-test-server-id-here
TWITCH_CLIENT_ID=your-twitch-client-id-here
TWITCH_CLIENT_SECRET=your-twitch-client-secret-here
DATABASE_URL="file:./downtoplay.db"
```

### 3. Initialize Database & Register Commands

```bash
npm run db:generate
npm run db:push
npm run deploy-commands
```

### 4. Run

```bash
# Development (auto-reloads on file changes)
npm run dev

# Production
npm run build
npm start
```

## Scripts

- `npm run dev` — Run in watch mode with `tsx`
- `npm run build` — Generate Prisma client and compile TypeScript to `dist/`
- `npm start` — Run compiled production build
- `npm run deploy-commands` — Register `/dtp` slash commands with Discord
- `npm run db:generate` — Generate Prisma client into `src/generated/prisma`
- `npm run db:push` — Push `prisma/schema.prisma` changes to SQLite
- `npm run db:studio` — Open Prisma Studio to inspect the database

## AI Coding Skills (Optional)

Agent skill directories (`.agents/`, `.claude/`, `.windsurf/`) are gitignored. If you use an AI coding assistant (such as Antigravity) and want Prisma 7 guidance locally, you can install Prisma's official agent skills:

```bash
npx skills add prisma/skills
```
