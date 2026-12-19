const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { getPlayer, clearStalePlayer, stopPlayer } = require('../utils/player');

module.exports = {
    data: new SlashCommandBuilder().setName('stop').setDescription('🛑 Stop the radio and leave the voice channel.'),
    async execute(interaction) {
        clearStalePlayer(interaction.guild.id, interaction.guild);
        const player = getPlayer(interaction.guild.id);

        if (!player) {
            const noConnectionEmbed = new EmbedBuilder()
                .setColor('#FF0000')
                .setTitle('🚫 Error')
                .setDescription('I am not in a voice channel!');
            return interaction.reply({ embeds: [noConnectionEmbed], flags: MessageFlags.Ephemeral });
        }

        const userChannelId = interaction.member.voice.channelId;

        if (!userChannelId) {
            const noChannelEmbed = new EmbedBuilder()
                .setColor('#FF0000')
                .setTitle('🚫 Error')
                .setDescription('You need to be in a voice channel to use this command!');
            return interaction.reply({ embeds: [noChannelEmbed], flags: MessageFlags.Ephemeral });
        }

        if (player.connection.joinConfig.channelId !== userChannelId) {
            const notInSameVCEmbed = new EmbedBuilder()
                .setColor('#FF0000')
                .setTitle('🚫 Error')
                .setDescription("You're not in the same voice channel as me!");
            return interaction.reply({ embeds: [notInSameVCEmbed], flags: MessageFlags.Ephemeral });
        }

        stopPlayer(interaction.guild.id);
        const successEmbed = new EmbedBuilder()
            .setColor('#00FF00')
            .setTitle('✅ Success')
            .setDescription('Left the voice channel! 🚪');
        return interaction.reply({ embeds: [successEmbed], flags: MessageFlags.Ephemeral });
    },
};
