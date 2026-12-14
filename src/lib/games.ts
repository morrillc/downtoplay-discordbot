import prisma from "./prisma";
import { IgdbGame, isIgdbConfigured, searchIgdbGames } from "./igdb";

export async function findGameByTitle(title: string) {
  const candidates = await prisma.game.findMany({
    where: { title: { contains: title } },
    take: 25,
  });
  const lower = title.toLowerCase();
  return candidates.find((g) => g.title.toLowerCase() === lower) ?? null;
}

export async function upsertGameFromIgdb(igdbGame: IgdbGame) {
  const byIgdb = await prisma.game.findUnique({
    where: { igdbId: igdbGame.id },
  });
  if (byIgdb) return byIgdb;

  const byTitle = await findGameByTitle(igdbGame.name);
  if (byTitle) {
    return prisma.game.update({
      where: { id: byTitle.id },
      data: {
        igdbId: byTitle.igdbId ?? igdbGame.id,
        coverUrl: byTitle.coverUrl ?? igdbGame.coverUrl,
      },
    });
  }

  return prisma.game.create({
    data: {
      title: igdbGame.name,
      igdbId: igdbGame.id,
      coverUrl: igdbGame.coverUrl ?? null,
    },
  });
}

async function findExactIgdbMatch(title: string): Promise<IgdbGame | null> {
  if (!isIgdbConfigured()) return null;

  try {
    const matches = await searchIgdbGames(title, 5);
    const lower = title.toLowerCase();
    return matches.find((m) => m.name.toLowerCase() === lower) ?? null;
  } catch (err) {
    console.error(`IGDB lookup failed for "${title}":`, err);
    return null;
  }
}

export async function resolveGameFromPresence(
  title: string,
  discordAppId: string | null
) {
  let game = discordAppId
    ? await prisma.game.findUnique({ where: { discordAppId } })
    : null;

  if (!game) {
    game = await findGameByTitle(title);
  }

  if (game) {
    const updates: {
      discordAppId?: string;
      igdbId?: number;
      coverUrl?: string;
    } = {};

    if (discordAppId && !game.discordAppId) {
      const taken = await prisma.game.findUnique({ where: { discordAppId } });
      if (!taken) {
        updates.discordAppId = discordAppId;
      }
    }

    if (!game.igdbId) {
      const igdbMatch = await findExactIgdbMatch(game.title);
      if (igdbMatch) {
        const taken = await prisma.game.findUnique({
          where: { igdbId: igdbMatch.id },
        });
        if (!taken) {
          updates.igdbId = igdbMatch.id;
          if (!game.coverUrl && igdbMatch.coverUrl) {
            updates.coverUrl = igdbMatch.coverUrl;
          }
        }
      }
    }

    if (Object.keys(updates).length > 0) {
      game = await prisma.game.update({
        where: { id: game.id },
        data: updates,
      });
    }

    return game;
  }

  // Not found by discordAppId or title — try exact IGDB match before creating
  const igdbMatch = await findExactIgdbMatch(title);
  if (igdbMatch) {
    const byIgdb = await prisma.game.findUnique({
      where: { igdbId: igdbMatch.id },
    });
    if (byIgdb) {
      if (discordAppId && !byIgdb.discordAppId) {
        return prisma.game.update({
          where: { id: byIgdb.id },
          data: { discordAppId },
        });
      }
      return byIgdb;
    }

    return prisma.game.create({
      data: {
        title: igdbMatch.name,
        igdbId: igdbMatch.id,
        discordAppId,
        coverUrl: igdbMatch.coverUrl ?? null,
      },
    });
  }

  return prisma.game.create({
    data: {
      title,
      discordAppId,
    },
  });
}
