import {
  ActionRowBuilder,
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
} from "discord.js";
import prisma from "../lib/prisma";
import { findGameByTitle, upsertGameFromIgdb } from "../lib/games";
import { getIgdbGameById, IgdbGame, searchIgdbGames } from "../lib/igdb";

type ListIntent = "OWN" | "WANT";

// Command Definition

export const data = new SlashCommandBuilder()
  .setName("dtp")
  .setDescription("DownToPlay - Track games you want to play with friends")
  .addSubcommand((sub) =>
    sub
      .setName("own")
      .setDescription("Mark a game as owned (it's in your library)")
      .addStringOption((opt) =>
        opt
          .setName("game")
          .setDescription("Name of the game")
          .setRequired(true)
          .setAutocomplete(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("want")
      .setDescription("Mark a game as want-to-play")
      .addStringOption((opt) =>
        opt
          .setName("game")
          .setDescription("Name of the game")
          .setRequired(true)
          .setAutocomplete(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("remove")
      .setDescription("Remove a game from both your lists")
      .addStringOption((opt) =>
        opt
          .setName("game")
          .setDescription("Name of the game to remove")
          .setRequired(true)
          .setAutocomplete(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("list")
      .setDescription("View your game profile (or another user's)")
      .addUserOption((opt) =>
        opt
          .setName("user")
          .setDescription("User whose profile to view (defaults to you)")
          .setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("game")
      .setDescription("See who owns or wants to play a specific game")
      .addStringOption((opt) =>
        opt
          .setName("game")
          .setDescription("Name of the game")
          .setRequired(true)
          .setAutocomplete(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("top")
      .setDescription("See the most wanted games in this server")
  );

// Command Execution

export async function execute(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const subcommand = interaction.options.getSubcommand();

  switch (subcommand) {
    case "own":
      return handleOwn(interaction);
    case "want":
      return handleWant(interaction);
    case "remove":
      return handleRemove(interaction);
    case "list":
      return handleList(interaction);
    case "game":
    case "who":
      return handleWho(interaction);
    case "top":
      return handleTop(interaction);
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        ephemeral: true,
      });
  }
}

// Helper Functions

async function ensureUser(userId: string) {
  return prisma.user.upsert({
    where: { id: userId },
    update: {},
    create: { id: userId },
  });
}

async function promptIgdbSelection(
  interaction: ChatInputCommandInteraction,
  gameTitle: string,
  intent: ListIntent
): Promise<void> {
  await interaction.deferReply({ ephemeral: true });

  let igdbMatches: IgdbGame[] = [];
  try {
    igdbMatches = await searchIgdbGames(gameTitle, 10);
  } catch (err) {
    console.error("IGDB search failed:", err);
    await interaction.editReply({
      content: "Failed to search IGDB right now. Please try again later.",
    });
    return;
  }

  if (igdbMatches.length === 0) {
    await interaction.editReply({
      content: `Could not find **${gameTitle}** on IGDB. Check the spelling and try again.`,
    });
    return;
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(`dtp_igdb_pick:${intent}`)
    .setPlaceholder("Select the matching game from IGDB...")
    .addOptions(
      igdbMatches.slice(0, 25).map((g) => ({
        label: g.releaseYear
          ? `${g.name} (${g.releaseYear})`.slice(0, 100)
          : g.name.slice(0, 100),
        value: String(g.id),
        description: `IGDB #${g.id}`,
      }))
    );

  await interaction.editReply({
    content: `**${gameTitle}** isn't in the database yet. Pick the exact game from IGDB below:`,
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
    ],
  });
}

export async function handleIgdbSelectMenu(
  interaction: StringSelectMenuInteraction
): Promise<boolean> {
  if (!interaction.customId.startsWith("dtp_igdb_pick:")) return false;

  const intent = interaction.customId.split(":")[1] as ListIntent;
  const igdbId = Number(interaction.values[0]);

  await interaction.deferUpdate();

  const igdbGame = await getIgdbGameById(igdbId);
  if (!igdbGame) {
    await interaction.editReply({
      content: "Could not fetch that game from IGDB. Please try again.",
      components: [],
    });
    return true;
  }

  await ensureUser(interaction.user.id);
  const game = await upsertGameFromIgdb(igdbGame);

  if (intent === "OWN") {
    const result = await applyOwn(interaction.user.id, game);
    await interaction.editReply({
      content: result.ephemeralMessage,
      components: [],
    });
    if (result.publicEmbed) {
      await interaction.followUp({ embeds: [result.publicEmbed] });
    }
  } else {
    const result = await applyWant(interaction.user.id, game);
    await interaction.editReply({
      content: result.ephemeralMessage,
      components: [],
    });
    if (result.publicEmbed) {
      await interaction.followUp({ embeds: [result.publicEmbed] });
    }
  }

  return true;
}

function getGuildMemberIds(
  interaction: ChatInputCommandInteraction,
  excludeUserId?: string
): string[] {
  if (!interaction.guild) return [];
  const ids = [...interaction.guild.members.cache.keys()];
  return excludeUserId ? ids.filter((id) => id !== excludeUserId) : ids;
}

export async function autocomplete(
  interaction: AutocompleteInteraction
): Promise<void> {
  const focused = interaction.options.getFocused().toLowerCase();
  const subcommand = interaction.options.getSubcommand();

  let games: { id: number; title: string }[];

  if (subcommand === "remove") {
    const userGames = await prisma.userGame.findMany({
      where: {
        userId: interaction.user.id,
        OR: [{ owns: true }, { wantsToPlay: true }],
        game: { title: { contains: focused } },
      },
      include: { game: true },
      take: 25,
    });
    games = userGames.map((ug) => ug.game);
  } else {
    games = await prisma.game.findMany({
      where: { title: { contains: focused } },
      orderBy: { title: "asc" },
      take: 25, // Discord allows max 25 autocomplete results
    });
  }

  await interaction.respond(
    games.map((g) => ({ name: g.title, value: g.title }))
  );
}

// /dtp own

async function applyOwn(userId: string, game: { id: number; title: string }) {
  const existing = await prisma.userGame.findUnique({
    where: { userId_gameId: { userId, gameId: game.id } },
  });

  if (existing?.owns) {
    return {
      ephemeralMessage: `You already have **${game.title}** marked as owned!`,
      publicEmbed: null,
    };
  }

  await prisma.userGame.upsert({
    where: { userId_gameId: { userId, gameId: game.id } },
    update: { owns: true },
    create: { userId, gameId: game.id, owns: true },
  });

  const wanters = await prisma.userGame.findMany({
    where: {
      gameId: game.id,
      wantsToPlay: true,
      userId: { not: userId },
    },
  });

  if (wanters.length > 0) {
    const mentions = wanters.map((w) => `<@${w.userId}>`).join(", ");
    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle("You own a game people want to play!")
      .setDescription(
        `<@${userId}> just added **${game.title}** to their library!\n\n` +
          `Wants to play: ${mentions}`
      )
      .setFooter({ text: "DownToPlay" })
      .setTimestamp();

    return {
      ephemeralMessage: `Marked **${game.title}** as owned!`,
      publicEmbed: embed,
    };
  }

  return {
    ephemeralMessage: `Marked **${game.title}** as owned!`,
    publicEmbed: null,
  };
}

async function handleOwn(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const gameTitle = interaction.options.getString("game", true).trim();
  if (!gameTitle) {
    await interaction.reply({ content: "Please provide a game name.", ephemeral: true });
    return;
  }

  const game = await findGameByTitle(gameTitle);
  if (!game) {
    await promptIgdbSelection(interaction, gameTitle, "OWN");
    return;
  }

  await ensureUser(interaction.user.id);
  const result = await applyOwn(interaction.user.id, game);

  if (result.publicEmbed) {
    await interaction.reply({ embeds: [result.publicEmbed] });
  } else {
    await interaction.reply({
      content: result.ephemeralMessage,
      ephemeral: true,
    });
  }
}

// /dtp want

async function applyWant(userId: string, game: { id: number; title: string }) {
  const existing = await prisma.userGame.findUnique({
    where: { userId_gameId: { userId, gameId: game.id } },
  });

  if (existing?.wantsToPlay) {
    return {
      ephemeralMessage: `**${game.title}** is already on your want-to-play list!`,
      publicEmbed: null,
    };
  }

  await prisma.userGame.upsert({
    where: { userId_gameId: { userId, gameId: game.id } },
    update: { wantsToPlay: true },
    create: { userId, gameId: game.id, wantsToPlay: true },
  });

  const relevantUsers = await prisma.userGame.findMany({
    where: {
      gameId: game.id,
      userId: { not: userId },
      OR: [{ owns: true }, { wantsToPlay: true }],
    },
  });

  const otherOwners = relevantUsers.filter((u) => u.owns);
  const otherWanters = relevantUsers.filter((u) => u.wantsToPlay);

  if (otherOwners.length > 0 || otherWanters.length > 0) {
    const lines: string[] = [];

    if (otherWanters.length > 0) {
      const mentions = otherWanters.map((w) => `<@${w.userId}>`).join(", ");
      lines.push(`**Also wants to play:** ${mentions}`);
    }
    if (otherOwners.length > 0) {
      const mentions = otherOwners.map((o) => `<@${o.userId}>`).join(", ");
      lines.push(`**Owns it:** ${mentions}`);
    }

    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle("Match Found!")
      .setDescription(
        `<@${userId}> wants to play **${game.title}**!\n\n` +
          lines.join("\n")
      )
      .setFooter({ text: "DownToPlay" })
      .setTimestamp();

    return {
      ephemeralMessage: `Added **${game.title}** to your want-to-play list!`,
      publicEmbed: embed,
    };
  }

  return {
    ephemeralMessage: `Added **${game.title}** to your want-to-play list!`,
    publicEmbed: null,
  };
}

async function handleWant(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const gameTitle = interaction.options.getString("game", true).trim();
  if (!gameTitle) {
    await interaction.reply({ content: "Please provide a game name.", ephemeral: true });
    return;
  }

  const game = await findGameByTitle(gameTitle);
  if (!game) {
    await promptIgdbSelection(interaction, gameTitle, "WANT");
    return;
  }

  await ensureUser(interaction.user.id);
  const result = await applyWant(interaction.user.id, game);

  if (result.publicEmbed) {
    await interaction.reply({ embeds: [result.publicEmbed] });
  } else {
    await interaction.reply({
      content: result.ephemeralMessage,
      ephemeral: true,
    });
  }
}

// /dtp remove

async function handleRemove(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const gameTitle = interaction.options.getString("game", true).trim();

  const game = await prisma.game.findUnique({ where: { title: gameTitle } });

  if (!game) {
    await interaction.reply({
      content: `Game **${gameTitle}** not found in the database.`,
      ephemeral: true,
    });
    return;
  }

  const existing = await prisma.userGame.findUnique({
    where: { userId_gameId: { userId: interaction.user.id, gameId: game.id } },
  });

  if (!existing || (!existing.owns && !existing.wantsToPlay)) {
    await interaction.reply({
      content: `**${game.title}** wasn't on any of your lists.`,
      ephemeral: true,
    });
    return;
  }

  const removedFrom: string[] = [];
  if (existing.owns) removedFrom.push("owned");
  if (existing.wantsToPlay) removedFrom.push("want-to-play");

  // Delete the junction row so we don't accumulate dead data
  await prisma.userGame.delete({
    where: { userId_gameId: { userId: interaction.user.id, gameId: game.id } },
  });

  await interaction.reply({
    content: `Removed **${game.title}** from your ${removedFrom.join(" and ")} list${removedFrom.length > 1 ? "s" : ""}.`,
    ephemeral: true,
  });
}

// /dtp list

async function handleList(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const targetUser = interaction.options.getUser("user") ?? interaction.user;

  const userGames = await prisma.userGame.findMany({
    where: {
      userId: targetUser.id,
      OR: [{ owns: true }, { wantsToPlay: true }],
    },
    include: { game: true },
    orderBy: { addedAt: "desc" },
  });

  if (userGames.length === 0) {
    const msg =
      targetUser.id === interaction.user.id
        ? "You don't have any games on your lists yet!\nUse `/dtp own` and `/dtp want` to get started."
        : `**${targetUser.displayName}** doesn't have any games on their lists.`;
    await interaction.reply({ content: msg, ephemeral: true });
    return;
  }

  const wants: string[] = [];
  const owns: string[] = [];

  for (const ug of userGames) {
    if (ug.wantsToPlay) {
      wants.push(`• ${ug.game.title} ${ug.owns ? " :video_game:" : ""}`);
    } else if (ug.owns) {
      owns.push(`• ${ug.game.title} :video_game:`);
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${targetUser.displayName}'s Game Profile`)
    .setThumbnail(targetUser.displayAvatarURL())
    .setTimestamp();

  if (wants.length > 0) {
    embed.addFields({
      name: `Wants to Play (${wants.length})`,
      value: wants.join("\n"),
    });
  }

  if (owns.length > 0) {
    embed.addFields({
      name: `Owns (${owns.length})`,
      value: owns.join("\n"),
    });
  }

  embed.setFooter({
    text: `${userGames.length} game${userGames.length !== 1 ? "s" : ""} total • DownToPlay`,
  });

  await interaction.reply({ embeds: [embed] });
}

// /dtp who

async function handleWho(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const gameTitle = interaction.options.getString("game", true).trim();

  const game = await prisma.game.findUnique({
    where: { title: gameTitle },
    include: { users: true },
  });

  if (!game) {
    await interaction.reply({
      content: `Nobody has added **${gameTitle}** yet. Be the first with \`/dtp own\` or \`/dtp want\`!`,
      ephemeral: true,
    });
    return;
  }

  const guildMemberIds = new Set(getGuildMemberIds(interaction));
  const relevantUsers = game.users.filter(
    (u) => guildMemberIds.has(u.userId) && (u.owns || u.wantsToPlay)
  );

  if (relevantUsers.length === 0) {
    await interaction.reply({
      content: `**${game.title}**\nNobody in this server currently owns or wants to play this game.`,
      ephemeral: true,
    });
    return;
  }

  const wantsIds: string[] = [];
  const ownsIds: string[] = [];

  for (const u of relevantUsers) {
    if (u.owns && u.wantsToPlay) {
      wantsIds.push(`<@${u.userId}> :video_game:`);
    } else if (u.wantsToPlay) {
      wantsIds.push(`<@${u.userId}>`);
    } else if (u.owns) {
      ownsIds.push(u.userId);
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0xfee75c)
    .setTitle(`${game.title}`)
    .setTimestamp();

  if (wantsIds.length > 0) {
    embed.addFields({
      name: `Wants to Play (${wantsIds.length})`,
      value: wantsIds.join("\n"),
    });
  }

  if (ownsIds.length > 0) {
    embed.addFields({
      name: `Owns It (${ownsIds.length})`,
      value: ownsIds.join("\n"),
    });
  }

  embed.setFooter({
    text: `${relevantUsers.length} player${relevantUsers.length !== 1 ? "s" : ""} • DownToPlay`,
  });

  await interaction.reply({ embeds: [embed] });
}

// /dtp top

async function handleTop(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const guildMemberIds = getGuildMemberIds(interaction);

  // Get games that server members want to play, ranked by count
  const games = await prisma.game.findMany({
    where: {
      users: {
        some: {
          userId: { in: guildMemberIds },
          wantsToPlay: true,
        },
      },
    },
    include: {
      users: {
        where: { userId: { in: guildMemberIds } },
      },
    },
    take: 10,
  });

  // Sort by count of wantsToPlay among guild members descending
  games.sort((a, b) => {
    const aCount = a.users.filter((u) => u.wantsToPlay).length;
    const bCount = b.users.filter((u) => u.wantsToPlay).length;
    return bCount - aCount;
  });

  if (games.length === 0) {
    await interaction.reply({
      content: "No games on want-to-play lists yet! Use `/dtp want` to be the first.",
      ephemeral: true,
    });
    return;
  }

  const medals = ["🥇", "🥈", "🥉"];
  const leaderboard = games
    .map((g, i) => {
      const prefix = medals[i] ?? `**${i + 1}.**`;
      const wantCount = g.users.filter((u) => u.wantsToPlay).length;
      const ownCount = g.users.filter((u) => u.owns).length;
      let detail = `${wantCount} want to play`;
      if (ownCount > 0) detail += ` · ${ownCount} own it`;
      return `${prefix} **${g.title}** — ${detail}`;
    })
    .join("\n");

  const embed = new EmbedBuilder()
    .setColor(0xeb459e)
    .setTitle("Most Wanted Games")
    .setDescription(leaderboard)
    .setFooter({ text: "DownToPlay • Top games in this server" })
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}
