import {
  Client,
  Events,
  EmbedBuilder,
  Presence,
  ActivityType,
} from "discord.js";
import prisma from "../lib/prisma";

// Cooldown: don't DM a user more than once every 6 hours
const COOLDOWN_MS = 6 * 60 * 60 * 1000;

export function register(client: Client): void {
  client.on(
    Events.PresenceUpdate,
    async (oldPresence: Presence | null, newPresence: Presence) => {
      try {
        const userId = newPresence.userId;
        const guild = newPresence.guild;
        if (!guild) return;

        // Ignore bot presences
        if (newPresence.user?.bot) return;

        // ─── 1. Passive Library Detection ──────────────────────────────────────
        // Whenever a user is detected playing a game, record owns: true & lastPlayedAt
        const playingActivities = newPresence.activities.filter(
          (activity) =>
            activity.type === ActivityType.Playing && activity.name?.trim()
        );

        for (const activity of playingActivities) {
          const gameTitle = activity.name.trim();
          if (!gameTitle) continue;

          try {
            await prisma.user.upsert({
              where: { id: userId },
              update: {},
              create: { id: userId },
            });

            const game = await prisma.game.upsert({
              where: { title: gameTitle },
              update: {},
              create: { title: gameTitle },
            });

            await prisma.userGame.upsert({
              where: { userId_gameId: { userId, gameId: game.id } },
              update: {
                owns: true,
                lastPlayedAt: new Date(),
              },
              create: {
                userId,
                gameId: game.id,
                owns: true,
                lastPlayedAt: new Date(),
              },
            });
          } catch (err) {
            console.error(
              `Error in passive library detection for "${gameTitle}":`,
              err
            );
          }
        }

        // ─── 2. Login Notification (DM) ────────────────────────────────────────
        // Only trigger when a user goes from offline/invisible → online
        const wasOffline =
          !oldPresence ||
          oldPresence.status === "offline" ||
          oldPresence.status === "invisible";
        const isOnline =
          newPresence.status === "online" ||
          newPresence.status === "idle" ||
          newPresence.status === "dnd";

        if (!wasOffline || !isOnline) return;

        // Check if user exists and has DM notifications enabled
        const user = await prisma.user.findUnique({
          where: { id: userId },
        });

        if (!user || !user.dmOnLogin) return;

        // Check cooldown
        if (user.lastNotified) {
          const elapsed = Date.now() - user.lastNotified.getTime();
          if (elapsed < COOLDOWN_MS) return;
        }

        // Get the user's want-to-play list
        const userWantedGames = await prisma.userGame.findMany({
          where: { userId, wantsToPlay: true },
          include: {
            game: {
              include: { users: true },
            },
          },
        });

        if (userWantedGames.length === 0) return;

        // Get all online members in this guild
        const members = await guild.members.fetch({ withPresences: true });
        const onlineMembers = members.filter(
          (m) =>
            m.id !== userId &&
            m.presence &&
            m.presence.status !== "offline" &&
            m.presence.status !== "invisible"
        );
        const onlineMemberIds = new Set(onlineMembers.map((m) => m.id));

        // Build the list: for each game I want to play, who's online that also
        // wants to play or owns it?
        const lines: string[] = [];

        for (const ug of userWantedGames) {
          const onlineUsers = ug.game.users.filter(
            (u) => u.userId !== userId && onlineMemberIds.has(u.userId)
          );

          const onlineOwners = onlineUsers
            .filter((u) => u.owns)
            .map((u) => `<@${u.userId}>`);

          const onlineWanters = onlineUsers
            .filter((u) => u.wantsToPlay)
            .map((u) => `<@${u.userId}>`);

          const parts: string[] = [];
          if (onlineOwners.length > 0) parts.push(`owns: ${onlineOwners.join(", ")}`);
          if (onlineWanters.length > 0) parts.push(`wants: ${onlineWanters.join(", ")}`);

          if (parts.length > 0) {
            lines.push(`• **${ug.game.title}** — ${parts.join(" · ")}`);
          }
        }

        // Only send a DM if there are actual online matches
        if (lines.length === 0) return;

        const embed = new EmbedBuilder()
          .setColor(0x5865f2)
          .setTitle("👋 Welcome back!")
          .setDescription(
            `Your online friends who share games on your want-to-play list:\n\n${lines.join("\n")}`
          )
          .setFooter({
            text: "DownToPlay • Use /dtp remove to manage your lists",
          })
          .setTimestamp();

        const discordUser = await client.users.fetch(userId);
        await discordUser.send({ embeds: [embed] });

        // Update cooldown timestamp
        await prisma.user.update({
          where: { id: userId },
          data: { lastNotified: new Date() },
        });
      } catch (error) {
        // DMs may fail if the user has them disabled — silently ignore
        if ((error as any)?.code === 50007) return;
        console.error("Error in presenceUpdate:", error);
      }
    }
  );
}
