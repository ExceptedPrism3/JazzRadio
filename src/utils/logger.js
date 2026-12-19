const fs = require('fs');
const path = require('path');
const util = require('util');

const logDirectory = path.join(__dirname, '../../logs');
const MAX_LOG_DAYS = 14;

if (!fs.existsSync(logDirectory)) {
    fs.mkdirSync(logDirectory, { recursive: true });
}

function getFormattedDate() {
    const date = new Date();
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
}

function pruneOldLogs() {
    const cutoff = Date.now() - MAX_LOG_DAYS * 24 * 60 * 60 * 1000;
    try {
        for (const file of fs.readdirSync(logDirectory)) {
            if (!file.endsWith('.log')) continue;
            const fullPath = path.join(logDirectory, file);
            if (fs.statSync(fullPath).mtimeMs < cutoff) {
                fs.unlinkSync(fullPath);
            }
        }
    } catch {
        // ignore cleanup errors
    }
}

let currentLogDate = getFormattedDate();
let logStream = fs.createWriteStream(path.join(logDirectory, `${currentLogDate}.log`), { flags: 'a' });
pruneOldLogs();

function writeLog(level, args) {
    const today = getFormattedDate();
    if (today !== currentLogDate) {
        logStream.end();
        currentLogDate = today;
        logStream = fs.createWriteStream(path.join(logDirectory, `${currentLogDate}.log`), { flags: 'a' });
        pruneOldLogs();
    }
    const timestamp = new Date().toISOString();
    logStream.write(`[${timestamp}] [${level}] ${util.format(...args)}\n`);
}

module.exports = {
    info: (...args) => {
        console.log('[INFO]', ...args);
        writeLog('INFO', args);
    },
    warn: (...args) => {
        console.warn('[WARN]', ...args);
        writeLog('WARN', args);
    },
    error: (...args) => {
        console.error('[ERROR]', ...args);
        writeLog('ERROR', args);
    },
};
