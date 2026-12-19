const { Events, EmbedBuilder, MessageFlags } = require('discord.js');
const { getPlayer, clearStalePlayer, stopPlayer } = require('../utils/player');
const logger = require('../utils/logger');

async function replyWithError(interaction) {
    const payload = {
        content: 'There was an error while executing this command!',
        flags: MessageFlags.Ephemeral,
    };
    try {
        if (interaction.replied || interaction.deferred) {
            await interaction.followUp(payload);
        } else {
            await interaction.reply(payload);
        }
    } catch (err) {
        logger.error('Failed to send error reply:', err);
    }
}

module.exports = {
    name: Events.InteractionCreate,
    async execute(interaction) {
        // Handle Button Interactions
        if (interaction.isButton()) {
            if (interaction.customId === 'stop_radio') {
                try {
                    clearStalePlayer(interaction.guild.id, interaction.guild);
                    const player = getPlayer(interaction.guild.id);

                    if (!player) {
                        const embed = new EmbedBuilder()
                            .setColor('#FF0000')
                            .setTitle('🚫 Error')
                            .setDescription('I am not in a voice channel!');
                        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
                    }

                    const userChannelId = interaction.member.voice.channelId;
                    if (!userChannelId) {
                        const embed = new EmbedBuilder()
                            .setColor('#FF0000')
                            .setTitle('🚫 Error')
                            .setDescription('You need to be in a voice channel to stop the radio!');
                        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
                    }

                    if (player.connection.joinConfig.channelId !== userChannelId) {
                        const embed = new EmbedBuilder()
                            .setColor('#FF0000')
                            .setTitle('🚫 Error')
                            .setDescription("You're not in the same voice channel as me!");
                        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
                    }

                    stopPlayer(interaction.guild.id);
                    await interaction.reply({
                        content: '🛑 Radio stopped and left the channel.',
                        flags: MessageFlags.Ephemeral,
                    });
                } catch (error) {
                    logger.error('Error handling stop_radio button:', error);
                    await replyWithError(interaction);
                }
                return;
            }
        }

        // Handle Slash Commands
        if (!interaction.isChatInputCommand()) return;

        const command = interaction.client.commands.get(interaction.commandName);
        if (!command) return;

        try {
            await command.execute(interaction);
        } catch (error) {
            logger.error(`Error executing command: ${interaction.commandName}`, error);
            await replyWithError(interaction);
        }
    },
};
