const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    PermissionsBitField,
    MessageFlags,
} = require('discord.js');
const { getPlayer, isPlayerActive, clearStalePlayer, createPlayer } = require('../utils/player');
const logger = require('../utils/logger');

const REQUIRED_VOICE_PERMS = [
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.Connect,
    PermissionsBitField.Flags.Speak,
];

module.exports = {
    data: new SlashCommandBuilder().setName('play').setDescription('Plays the radio stream in the voice channel'),
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const channel = interaction.member.voice.channel;
        if (!channel) {
            const noChannelEmbed = new EmbedBuilder()
                .setColor('#FF0000')
                .setTitle('🚫 Error')
                .setDescription('You need to be in a voice channel to use this command!');
            return interaction.editReply({ embeds: [noChannelEmbed] });
        }

        const botPerms = channel.permissionsFor(interaction.client.user);
        if (!botPerms || !botPerms.has(REQUIRED_VOICE_PERMS)) {
            const noPermsEmbed = new EmbedBuilder()
                .setColor('#FF0000')
                .setTitle('🚫 Missing Permissions')
                .setDescription('I need **View Channel**, **Connect**, and **Speak** permissions in that voice channel!');
            return interaction.editReply({ embeds: [noPermsEmbed] });
        }

        clearStalePlayer(interaction.guild.id, interaction.guild);
        const existing = getPlayer(interaction.guild.id);

        if (existing && isPlayerActive(interaction.guild.id)) {
            const sameChannel = existing.connection.joinConfig.channelId === channel.id;
            const messageEmbed = new EmbedBuilder()
                .setColor(sameChannel ? '#FFFF00' : '#FF0000')
                .setTitle(sameChannel ? '⚠️ Already Playing' : '🚫 Error')
                .setDescription(
                    sameChannel
                        ? 'I am already playing Jazz in this voice channel!'
                        : 'I am already playing Jazz in another voice channel!',
                );
            return interaction.editReply({ embeds: [messageEmbed] });
        }

        try {
            await createPlayer(interaction.guild, channel.id);
        } catch (error) {
            logger.error('Error creating player:', error);
            const errorEmbed = new EmbedBuilder()
                .setColor('#FF0000')
                .setTitle('🚫 Error')
                .setDescription('There was a problem joining the voice channel.');
            return interaction.editReply({ embeds: [errorEmbed] });
        }

        const successEmbed = new EmbedBuilder()
            .setColor('#00FF00')
            .setTitle('✅ Now Playing')
            .setDescription('The Jazz Radio stream is now playing 24/7! 🎷');

        const stopButton = new ButtonBuilder()
            .setCustomId('stop_radio')
            .setLabel('Stop Radio')
            .setStyle(ButtonStyle.Danger)
            .setEmoji('🛑');

        const row = new ActionRowBuilder().addComponents(stopButton);

        await interaction.editReply({ embeds: [successEmbed], components: [row] });
    },
};
