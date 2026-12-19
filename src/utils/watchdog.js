const { PermissionsBitField } = require('discord.js');
const { AudioPlayerStatus, VoiceConnectionStatus } = require('@discordjs/voice');
const { getChannels, removeChannel } = require('./database');
const { getPlayer, getAllPlayers, getSharedPlayerStatus, createPlayer, restartStream } = require('./player');
const logger = require('./logger');

const REQUIRED_VOICE_PERMS = [
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.Connect,
    PermissionsBitField.Flags.Speak,
];

// Map of guildId -> { attempts: number, nextAttemptTime: number }
const backoffMap = new Map();

// Prevents overlapping watchdog runs
let isRunning = false;

function getBackoffDelay(attempts, maxMs = 10 * 60 * 1000) {
    // 10s, 20s, 40s, 80s, 160s, ... capped at maxMs (default 10m; 30m for missing permissions)
    return Math.min(maxMs, 10000 * Math.pow(2, Math.max(0, attempts - 1)));
}

async function checkGuild(client, guildId, channelId) {
    const now = Date.now();
    const backoff = backoffMap.get(guildId) || { attempts: 0, nextAttemptTime: 0 };

    if (now < backoff.nextAttemptTime) {
        return;
    }

    try {
        let guild = client.guilds.cache.get(guildId);
        if (!guild) {
            try {
                guild = await client.guilds.fetch(guildId);
            } catch (err) {
                if (err.code === 10004) {
                    logger.info(`Watchdog: Guild ${guildId} no longer exists or bot left; removing from DB.`);
                    removeChannel(guildId);
                    backoffMap.delete(guildId);
                    return;
                }
                logger.warn(`Watchdog: Could not fetch guild ${guildId}: ${err.message}`);
                backoff.attempts++;
                backoff.nextAttemptTime = now + getBackoffDelay(backoff.attempts);
                backoffMap.set(guildId, backoff);
                return;
            }
        }

        if (!guild) return;

        let channel;
        try {
            channel = await guild.channels.fetch(channelId);
        } catch (err) {
            if (err.code === 10003) {
                logger.info(`Watchdog: Channel ${channelId} in guild ${guildId} was deleted; removing from DB.`);
                removeChannel(guildId);
                backoffMap.delete(guildId);
                return;
            }
            logger.warn(`Watchdog: Could not fetch channel ${channelId} in guild ${guildId}: ${err.message}`);
            backoff.attempts++;
            backoff.nextAttemptTime = now + getBackoffDelay(backoff.attempts);
            backoffMap.set(guildId, backoff);
            return;
        }

        if (!channel || !channel.isVoiceBased()) {
            logger.info(`Watchdog: Channel ${channelId} in guild ${guildId} is missing or not voice; removing from DB.`);
            removeChannel(guildId);
            backoffMap.delete(guildId);
            return;
        }

        // Check permissions before attempting to join so we don't hang for 45s on restricted channels
        const botPerms = channel.permissionsFor(client.user);
        if (!botPerms || !botPerms.has(REQUIRED_VOICE_PERMS)) {
            if (backoff.attempts === 0) {
                logger.warn(
                    `Watchdog: Missing ViewChannel/Connect/Speak in ${guild.name} (${guildId}) #${channel.name}. Backing off.`,
                );
            }
            backoff.attempts++;
            backoff.nextAttemptTime = now + getBackoffDelay(backoff.attempts, 30 * 60 * 1000);
            backoffMap.set(guildId, backoff);
            return;
        }

        const playerInstance = getPlayer(guildId);
        const me = guild.members.me || (await guild.members.fetchMe().catch(() => null));
        const currentChannelId = me?.voice?.channelId;

        const isVoiceHealthy =
            playerInstance &&
            playerInstance.connection &&
            playerInstance.connection.state.status === VoiceConnectionStatus.Ready &&
            currentChannelId === channelId;

        if (!isVoiceHealthy) {
            logger.info(
                `Watchdog: Healing voice connection for guild ${guild.name} (${guildId}) in channel ${channelId}`,
            );
            try {
                await createPlayer(guild, channelId);
                logger.info(`Watchdog: Successfully connected guild ${guild.name} (${guildId})`);
                backoffMap.delete(guildId);
            } catch (err) {
                logger.error(`Watchdog: Reconnection failed for guild ${guildId}:`, err);
                backoff.attempts++;
                backoff.nextAttemptTime = now + getBackoffDelay(backoff.attempts);
                backoffMap.set(guildId, backoff);
            }
            return;
        }

        // Guild is completely healthy, clear any backoff
        backoffMap.delete(guildId);
    } catch (error) {
        logger.error(`Watchdog: Unexpected error checking guild ${guildId}:`, error);
    }
}

async function runWatchdogCycle(client) {
    if (isRunning) return;
    isRunning = true;

    try {
        const channels = getChannels();
        if (!channels || channels.length === 0) {
            return;
        }

        for (const row of channels) {
            await checkGuild(client, row.guild_id, row.channel_id);
            // Small pause between guilds to avoid burst rate limits
            await new Promise((resolve) => setTimeout(resolve, 2000));
        }

        // Check shared AudioPlayer health once per cycle
        if (getAllPlayers().size > 0) {
            const status = getSharedPlayerStatus();
            if (status === AudioPlayerStatus.Idle || status === AudioPlayerStatus.AutoPaused) {
                logger.warn(`Watchdog: Shared AudioPlayer is ${status}. Restarting stream...`);
                restartStream();
            }
        }
    } catch (error) {
        logger.error('Watchdog cycle encountered error:', error);
    } finally {
        isRunning = false;
    }
}

function startWatchdog(client, intervalMs = 30000) {
    logger.info(`Starting Voice Watchdog supervisor (interval: ${intervalMs / 1000}s)`);

    // Run first cycle after 45 seconds to allow initial staggered startup to settle
    setTimeout(() => {
        runWatchdogCycle(client);
    }, 45000);

    return setInterval(() => {
        runWatchdogCycle(client);
    }, intervalMs);
}

module.exports = {
    startWatchdog,
    runWatchdogCycle,
};
