import { Client, Events } from "discord.js";

export function register(client: Client): void {
  client.once(Events.ClientReady, (readyClient) => {
    console.log(`DownToPlay is online as ${readyClient.user.tag}`);
    console.log(`Serving ${readyClient.guilds.cache.size} server(s)`);
  });
}
