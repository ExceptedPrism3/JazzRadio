const { Events, PermissionsBitField } = require('discord.js');
const { rotateStatus } = require('../utils/statusRotator');
const { getChannels, removeChannel } = require('../utils/database');
const { createPlayer } = require('../utils/player');
const { startWatchdog } = require('../utils/watchdog');
const logger = require('../utils/logger');

const REQUIRED_VOICE_PERMS = [
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.Connect,
    PermissionsBitField.Flags.Speak,
];

module.exports = {
    name: Events.ClientReady,
    once: true,
    async execute(client) {
        logger.info(`Logged in as ${client.user.tag}!`);

        // Start rotating the status messages
        rotateStatus(client);

        // Start continuous 24/7 watchdog supervisor
        startWatchdog(client, 30000);

        // Initial staggered auto-rejoin for saved guilds
        const STARTUP_DELAY_MS = 10000;
        const STAGGER_MS = 4000;

        setTimeout(() => {
            const channels = getChannels();
            channels.forEach((row, index) => {
                setTimeout(async () => {
                    try {
                        let guild = client.guilds.cache.get(row.guild_id);
                        if (!guild) {
                            try {
                                guild = await client.guilds.fetch(row.guild_id);
                            } catch (fetchErr) {
                                if (fetchErr.code === 10004) {
                                    logger.info(`Startup: Guild ${row.guild_id} no longer exists; removing from DB.`);
                                    removeChannel(row.guild_id);
                                } else {
                                    logger.warn(`Startup: Could not fetch guild ${row.guild_id}: ${fetchErr.message}`);
                                }
                                return;
                            }
                        }

                        if (!guild) return;

                        let channel;
                        try {
                            channel = await guild.channels.fetch(row.channel_id);
                        } catch (chErr) {
                            if (chErr.code === 10003) {
                                logger.info(
                                    `Startup: Channel ${row.channel_id} in guild ${row.guild_id} deleted; removing from DB.`,
                                );
                                removeChannel(row.guild_id);
                            } else {
                                logger.warn(
                                    `Startup: Could not fetch channel ${row.channel_id} in guild ${row.guild_id}: ${chErr.message}`,
                                );
                            }
                            return;
                        }

                        if (!channel || !channel.isVoiceBased()) {
                            logger.info(
                                `Startup: Channel ${row.channel_id} in guild ${row.guild_id} is not a voice channel; removing from DB.`,
                            );
                            removeChannel(row.guild_id);
                            return;
                        }

                        const botPerms = channel.permissionsFor(client.user);
                        if (!botPerms || !botPerms.has(REQUIRED_VOICE_PERMS)) {
                            logger.warn(
                                `Startup: Skipping ${guild.name} (${row.guild_id}) #${channel.name}: missing ViewChannel/Connect/Speak permissions.`,
                            );
                            return;
                        }

                        logger.info(`Startup: Connecting to channel ${channel.name} in guild ${guild.name}`);
                        await createPlayer(guild, channel.id);
                    } catch (error) {
                        logger.error(`Startup: Failed to join channel for guild ${row.guild_id}:`, error);
                    }
                }, index * STAGGER_MS);
            });
        }, STARTUP_DELAY_MS);
    },
};
