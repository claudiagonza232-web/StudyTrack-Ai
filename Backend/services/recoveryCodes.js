const { randomBytes, randomInt, createHash, createHmac } = require('node:crypto');

const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

function makeBackupCodes() {
    return Array.from({ length: 8 }, () => randomBytes(16).toString('hex').toUpperCase().match(/.{8}/g).join('-'));
}

function backupHash(value) {
    if (typeof value !== 'string') return null;
    const code = value.trim().toUpperCase().replace(/-/g, '');
    if (!/^[0-9A-F]{32}$/.test(code)) return null;
    return createHash('sha256').update(`mindvault:backup:${code}`).digest('hex');
}

function makeEmailCode() {
    return String(randomInt(0, 1000000)).padStart(6, '0');
}

function emailCodeHash(purpose, id, code, secret = process.env.SESSION_SECRET) {
    if (typeof secret !== 'string' || secret.length < 32) throw new Error('Missing code signing secret');
    return createHmac('sha256', secret).update(JSON.stringify([purpose, String(id), code])).digest('hex');
}

module.exports = { CODE_TTL_MS, CODE_COOLDOWN_MS, MAX_ATTEMPTS, makeBackupCodes, backupHash, makeEmailCode, emailCodeHash };
