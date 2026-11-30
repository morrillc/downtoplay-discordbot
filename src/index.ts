import { Client, GatewayIntentBits } from "discord.js";
import { config } from "dotenv";

config();

import * as readyEvent from "./events/ready";
import * as interactionEvent from "./events/interactionCreate";
import * as presenceEvent from "./events/presenceUpdate";

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error(
    "Missing DISCORD_TOKEN in .env file.\n" +
      "   Copy .env.example to .env and fill in your bot token."
  );
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildPresences,
  ],
});

readyEvent.register(client);
interactionEvent.register(client);
presenceEvent.register(client);

client.login(token);
