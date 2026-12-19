const { SlashCommandBuilder, EmbedBuilder, MessageFlags, version: djsVersion } = require('discord.js');
const os = require('os');
const { getAllPlayers, getSharedPlayerStatus } = require('../utils/player');
const { getChannels } = require('../utils/database');

async function isOwner(interaction) {
    if (interaction.user.id === '403667971089760257') return true;
    try {
        const app = await interaction.client.application.fetch();
        if (app && app.owner) {
            if (app.owner.id === interaction.user.id) return true;
            if (app.owner.members && app.owner.members.has(interaction.user.id)) return true;
        }
    } catch {
        // ignore
    }
    return false;
}

function formatUptime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor(totalSeconds / 3600) % 24;
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const seconds = totalSeconds % 60;
    return `${days}d ${hours}h ${minutes}m ${seconds}s`;
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('stats')
        .setDescription('👑 Displays detailed bot and system statistics (Owner Only).'),
    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }); // Ephemeral, visible only to owner

        const ownerAllowed = await isOwner(interaction);
        if (!ownerAllowed) {
            const unauthorizedEmbed = new EmbedBuilder()
                .setColor('#FF0000')
                .setTitle('🚫 Unauthorized')
                .setDescription('This command is strictly restricted to the bot owner.');
            return interaction.editReply({ embeds: [unauthorizedEmbed] });
        }

        const client = interaction.client;
        const memory = process.memoryUsage();
        const totalMemGB = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);
        const freeMemGB = (os.freemem() / 1024 / 1024 / 1024).toFixed(2);
        const usedMemGB = (totalMemGB - freeMemGB).toFixed(2);
        const rssMB = (memory.rss / 1024 / 1024).toFixed(2);
        const heapUsedMB = (memory.heapUsed / 1024 / 1024).toFixed(2);
        const heapTotalMB = (memory.heapTotal / 1024 / 1024).toFixed(2);

        const totalGuilds = client.guilds.cache.size;
        const totalUsers = client.guilds.cache.reduce((acc, g) => acc + (g.memberCount || 0), 0);
        const wsPing = client.ws.ping >= 0 ? `${client.ws.ping}ms` : 'Calculating...';
        const roundTrip = `${Date.now() - interaction.createdTimestamp}ms`;

        const savedChannels = getChannels() || [];
        const activePlayers = getAllPlayers();

        // Build channel details
        let channelList;
        if (savedChannels.length === 0) {
            channelList = '_No channels configured in database._';
        } else {
            const lines = savedChannels.map((row) => {
                const guild = client.guilds.cache.get(row.guild_id);
                const guildName = guild ? guild.name : `Guild ${row.guild_id}`;
                const playerInstance = activePlayers.get(row.guild_id);
                const me = guild?.members.me;
                const inVC = me?.voice?.channelId === row.channel_id;

                let statusEmoji = '🔴';
                let statusText = 'Disconnected';

                if (inVC && playerInstance?.connection?.state?.status === 'ready') {
                    const audioStatus = getSharedPlayerStatus();
                    if (audioStatus === 'playing') {
                        statusEmoji = '🟢';
                        statusText = 'Playing';
                    } else if (audioStatus === 'buffering') {
                        statusEmoji = '🟡';
                        statusText = 'Buffering';
                    } else {
                        statusEmoji = '🟠';
                        statusText = `Idle (${audioStatus})`;
                    }
                }

                return `${statusEmoji} **${guildName}**: \`${statusText}\``;
            });
            channelList = lines.slice(0, 15).join('\n');
            if (lines.length > 15) {
                channelList += `\n_...and ${lines.length - 15} more_`;
            }
        }

        const statsEmbed = new EmbedBuilder()
            .setColor('#FFA500')
            .setTitle(`🎷 ${client.user.username} • System & Bot Stats`)
            .setDescription('Live telemetry and status overview (Owner View):')
            .addFields(
                {
                    name: '🤖 Bot Info',
                    value: [
                        `• **Tag:** ${client.user.tag}`,
                        `• **Uptime:** ${formatUptime(client.uptime || 0)}`,
                        `• **Guilds:** ${totalGuilds}`,
                        `• **Users:** ~${totalUsers.toLocaleString()}`,
                        `• **WS Latency:** ${wsPing}`,
                        `• **Response:** ${roundTrip}`,
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: '💻 System Resources',
                    value: [
                        `• **OS:** ${os.type()} ${os.arch()}`,
                        `• **Node:** ${process.version}`,
                        `• **Discord.js:** v${djsVersion}`,
                        `• **Heap:** ${heapUsedMB} / ${heapTotalMB} MB`,
                        `• **Process RSS:** ${rssMB} MB`,
                        `• **Sys RAM:** ${usedMemGB} / ${totalMemGB} GB`,
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: `📻 Radio Streams (${activePlayers.size} active / ${savedChannels.length} configured)`,
                    value: channelList,
                    inline: false,
                },
            )
            .setFooter({ text: `Requested by ${interaction.user.tag} • Owner Telemetry` })
            .setTimestamp();

        await interaction.editReply({ embeds: [statsEmbed] });
    },
};
