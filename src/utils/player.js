const {
    createAudioPlayer,
    createAudioResource,
    joinVoiceChannel,
    entersState,
    AudioPlayerStatus,
    VoiceConnectionStatus,
    VoiceConnectionDisconnectReason,
    NoSubscriberBehavior,
    StreamType,
} = require('@discordjs/voice');
const prism = require('prism-media');
const logger = require('./logger');
const db = require('./database');
const config = require('../../config.json');

const READY_TIMEOUT_MS = 45e3;
const KICK_CONFIRM_MS = 5000;
const STREAM_RETRY_MS = 3000;

// guildId -> { connection, player }
const players = new Map();

// Single shared AudioPlayer across all guilds: 1 FFmpeg process & 1 HTTP stream total.
let sharedPlayer = null;
let streamRetryTimer = null;
let cachedLibopusSupport = null;

function supportsLibopus() {
    if (cachedLibopusSupport === null) {
        try {
            cachedLibopusSupport = prism.FFmpeg.getInfo().output.includes('--enable-libopus');
        } catch {
            cachedLibopusSupport = false;
        }
    }
    return cachedLibopusSupport;
}

function createJazzResource() {
    const useOpus = supportsLibopus();
    const args = [
        '-reconnect',
        '1',
        '-reconnect_streamed',
        '1',
        '-reconnect_at_eof',
        '1',
        '-reconnect_delay_max',
        '5',
        '-analyzeduration',
        '0',
        '-probesize',
        '32768',
        '-loglevel',
        'error',
        '-user_agent',
        'JazzRadioDiscordBot/4.3',
        '-i',
        config.radioUrl,
        '-vn',
    ];

    if (useOpus) {
        args.push('-c:a', 'libopus', '-b:a', '128k', '-ar', '48000', '-ac', '2', '-f', 'ogg');
    } else {
        args.push('-f', 's16le', '-ar', '48000', '-ac', '2');
    }

    const ffmpeg = new prism.FFmpeg({ args });
    return createAudioResource(ffmpeg, {
        inputType: useOpus ? StreamType.OggOpus : StreamType.Raw,
        inlineVolume: false,
    });
}

function clearStreamRetry() {
    if (streamRetryTimer) {
        clearTimeout(streamRetryTimer);
        streamRetryTimer = null;
    }
}

function getSharedPlayer() {
    if (sharedPlayer) return sharedPlayer;

    sharedPlayer = createAudioPlayer({
        behaviors: {
            noSubscriber: NoSubscriberBehavior.Stop,
        },
    });

    // A stream error is always followed by Idle, so restarting on Idle covers both.
    sharedPlayer.on(AudioPlayerStatus.Idle, () => {
        if (players.size === 0) return;
        if (streamRetryTimer) return;

        streamRetryTimer = setTimeout(() => {
            streamRetryTimer = null;
            if (players.size === 0) return;
            if (sharedPlayer.state.status !== AudioPlayerStatus.Idle) return;

            try {
                logger.info('Restarting shared JazzRadio stream...');
                sharedPlayer.play(createJazzResource());
            } catch (error) {
                logger.error('Failed to restart shared JazzRadio stream:', error);
            }
        }, STREAM_RETRY_MS);
    });

    sharedPlayer.on('error', (error) => {
        logger.error('Shared AudioPlayer error:', error.message);
    });

    return sharedPlayer;
}

function stopSharedPlayerIfUnused() {
    if (players.size === 0 && sharedPlayer && sharedPlayer.state.status !== AudioPlayerStatus.Idle) {
        clearStreamRetry();
        sharedPlayer.stop(true);
        logger.info('No active voice channels left; stopped shared JazzRadio stream.');
    }
}

function getPlayer(guildId) {
    return players.get(guildId);
}

function getAllPlayers() {
    return players;
}

function getSharedPlayerStatus() {
    return sharedPlayer ? sharedPlayer.state.status : AudioPlayerStatus.Idle;
}

function isPlayerActive(guildId) {
    const playerInstance = players.get(guildId);
    if (!playerInstance || !playerInstance.connection) return false;
    return playerInstance.connection.state.status !== VoiceConnectionStatus.Destroyed;
}

function isPlayerPlaying(guildId) {
    if (!isPlayerActive(guildId)) return false;
    return getSharedPlayerStatus() === AudioPlayerStatus.Playing;
}

function safeDestroy(connection) {
    if (!connection || connection.state.status === VoiceConnectionStatus.Destroyed) return;
    try {
        connection.destroy();
    } catch {
        // ignore
    }
}

function clearStalePlayer(guildId, guild = null) {
    const playerInstance = players.get(guildId);
    if (!playerInstance || !playerInstance.connection) return;

    const destroyed = playerInstance.connection.state.status === VoiceConnectionStatus.Destroyed;
    const botChannelId = guild ? (guild.members.me?.voice?.channelId ?? null) : undefined;
    const mismatched =
        botChannelId !== undefined &&
        (botChannelId === null || playerInstance.connection.joinConfig.channelId !== botChannelId);

    if (destroyed || mismatched) {
        safeDestroy(playerInstance.connection);
        players.delete(guildId);
        stopSharedPlayerIfUnused();
    }
}

function waitForReady(connection, timeoutMs = READY_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
        if (connection.state.status === VoiceConnectionStatus.Ready) {
            resolve();
            return;
        }
        const timeout = setTimeout(() => {
            connection.removeListener(VoiceConnectionStatus.Ready, onReady);
            connection.removeListener(VoiceConnectionStatus.Destroyed, onDestroyed);
            reject(new Error('Voice connection timed out'));
        }, timeoutMs);
        const onReady = () => {
            clearTimeout(timeout);
            connection.removeListener(VoiceConnectionStatus.Destroyed, onDestroyed);
            resolve();
        };
        const onDestroyed = () => {
            clearTimeout(timeout);
            connection.removeListener(VoiceConnectionStatus.Ready, onReady);
            reject(new Error('Connection destroyed before ready'));
        };
        connection.once(VoiceConnectionStatus.Ready, onReady);
        connection.once(VoiceConnectionStatus.Destroyed, onDestroyed);
    });
}

function restartStream() {
    if (players.size === 0) return false;
    const player = getSharedPlayer();
    clearStreamRetry();
    try {
        player.play(createJazzResource());
        return true;
    } catch (error) {
        logger.error('Failed to restart shared JazzRadio stream:', error);
        return false;
    }
}

async function createPlayer(guild, channelId) {
    // If an existing healthy connection is already in this channel, ensure stream is playing
    const existing = players.get(guild.id);
    if (
        existing &&
        existing.connection &&
        existing.connection.state.status === VoiceConnectionStatus.Ready &&
        existing.connection.joinConfig.channelId === channelId
    ) {
        const player = getSharedPlayer();
        if (player.state.status === AudioPlayerStatus.Idle) {
            restartStream();
        }
        return player;
    }

    // Clean up any stale/broken connection first
    if (existing && existing.connection) {
        safeDestroy(existing.connection);
        players.delete(guild.id);
    }

    const connection = joinVoiceChannel({
        channelId,
        guildId: guild.id,
        adapterCreator: guild.voiceAdapterCreator,
    });

    try {
        await waitForReady(connection, READY_TIMEOUT_MS);
        logger.info(`Connection to voice channel ${channelId} in guild ${guild.id} is ready.`);
    } catch (error) {
        logger.error(`Failed to connect to voice channel in guild ${guild.id}:`, error);
        safeDestroy(connection);
        players.delete(guild.id);
        throw error;
    }

    const player = getSharedPlayer();
    connection.subscribe(player);
    players.set(guild.id, { connection, player });
    db.addChannel(guild.id, channelId);

    clearStreamRetry();
    if (player.state.status === AudioPlayerStatus.Idle) {
        player.play(createJazzResource());
    }

    // Keep DB in sync if bot is moved to another voice channel
    connection.on(VoiceConnectionStatus.Ready, () => {
        if (players.get(guild.id)?.connection === connection) {
            db.addChannel(guild.id, connection.joinConfig.channelId);
        }
    });

    // Voice connection disconnect handling (distinguish kick vs move vs transient drop)
    connection.on(VoiceConnectionStatus.Disconnected, async (_oldState, newState) => {
        if (
            newState.reason === VoiceConnectionDisconnectReason.WebSocketClose &&
            newState.closeCode === 4014
        ) {
            try {
                await entersState(connection, VoiceConnectionStatus.Connecting, KICK_CONFIRM_MS);
                return; // Moved to another channel; Discord is reconnecting us
            } catch {
                // Not reconnecting on its own
            }

            const botChannelId = guild.members.me?.voice?.channelId ?? null;
            if (botChannelId === null) {
                logger.info(`Removed from voice in guild ${guild.id} (kicked or channel deleted).`);
                safeDestroy(connection);
                players.delete(guild.id);
                db.removeChannel(guild.id);
                stopSharedPlayerIfUnused();
                return;
            }
        }

        try {
            await Promise.race([
                entersState(connection, VoiceConnectionStatus.Signalling, 15_000),
                entersState(connection, VoiceConnectionStatus.Connecting, 15_000),
            ]);
            // Recovered
        } catch {
            logger.warn(`Voice connection severed for guild ${guild.id}. Cleaning up for Watchdog healing...`);
            safeDestroy(connection);
            players.delete(guild.id);
            stopSharedPlayerIfUnused();
        }
    });

    connection.on(VoiceConnectionStatus.Destroyed, () => {
        if (players.get(guild.id)?.connection === connection) {
            players.delete(guild.id);
            stopSharedPlayerIfUnused();
        }
    });

    logger.info(`Subscribed guild ${guild.id} to shared JazzRadio stream (active streams: ${players.size}).`);
    return player;
}

function stopPlayer(guildId) {
    const playerInstance = players.get(guildId);
    if (playerInstance) {
        safeDestroy(playerInstance.connection);
        players.delete(guildId);
        db.removeChannel(guildId);
        stopSharedPlayerIfUnused();
    }
}

module.exports = {
    getPlayer,
    getAllPlayers,
    getSharedPlayerStatus,
    isPlayerActive,
    isPlayerPlaying,
    clearStalePlayer,
    restartStream,
    createPlayer,
    stopPlayer,
    createJazzResource,
};
