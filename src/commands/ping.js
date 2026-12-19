const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder().setName('ping').setDescription("Displays the bot's latency."),
    async execute(interaction) {
        const wsPing = Math.round(interaction.client.ws.ping);
        const start = Date.now();
        const embed = new EmbedBuilder()
            .setColor('Orange')
            .setTitle('🏓 Pong')
            .setDescription(`WebSocket Latency: **${wsPing}ms**`);

        await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });

        const roundtrip = Date.now() - start;
        embed.setDescription(`WebSocket: **${wsPing}ms** • Roundtrip: **${roundtrip}ms**`);
        await interaction.editReply({ embeds: [embed] });
    },
};
