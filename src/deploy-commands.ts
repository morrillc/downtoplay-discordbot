import { REST, Routes } from "discord.js";
import { config } from "dotenv";
import { data as dtpCommand } from "./commands/dtp";

config();

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const guildId = process.env.DISCORD_GUILD_ID;

if (!token || !clientId) {
  console.error(
    "Missing DISCORD_TOKEN or DISCORD_CLIENT_ID in .env file.\n" +
      "   Copy .env.example to .env and fill in your credentials."
  );
  process.exit(1);
}

const commands = [dtpCommand.toJSON()];

const rest = new REST({ version: "10" }).setToken(token);

(async () => {
  try {
    console.log("Registering slash commands...");

    if (guildId) {
      // Register to a single guild (instant, good for development)
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
        body: commands,
      });
      console.log(`Commands registered to guild ${guildId}`);
    } else {
      // Register globally (takes up to 1 hour to propagate)
      await rest.put(Routes.applicationCommands(clientId), {
        body: commands,
      });
      console.log("Commands registered globally (may take up to 1 hour)");
    }
  } catch (error) {
    console.error("Failed to register commands:", error);
    process.exit(1);
  }
})();
