import {
  Client,
  Events,
  Interaction,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
} from "discord.js";
import * as dtpCommand from "../commands/dtp";

export function register(client: Client): void {
  client.on(Events.InteractionCreate, async (interaction: Interaction) => {
    try {
      if (interaction.isAutocomplete()) {
        const autocompleteInteraction = interaction as AutocompleteInteraction;
        if (autocompleteInteraction.commandName === "dtp") {
          await dtpCommand.autocomplete(autocompleteInteraction);
        }
        return;
      }

      if (interaction.isChatInputCommand()) {
        const commandInteraction =
          interaction as ChatInputCommandInteraction;
        if (commandInteraction.commandName === "dtp") {
          await dtpCommand.execute(commandInteraction);
        }
        return;
      }

      if (interaction.isStringSelectMenu()) {
        await dtpCommand.handleIgdbSelectMenu(interaction);
        return;
      }
    } catch (error) {
      console.error("Error handling interaction:", error);

      // Try to respond with an error message if we haven't already replied
      if (interaction.isRepliable()) {
        const content = "Something went wrong. Please try again.";
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp({ content, ephemeral: true });
        } else {
          await interaction.reply({ content, ephemeral: true });
        }
      }
    }
  });
}
