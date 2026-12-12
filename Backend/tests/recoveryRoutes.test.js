const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const router = require('../routes/auth');
const { backupHash, emailCodeHash } = require('../services/recoveryCodes');
const secret = 'test-session-secret-with-at-least-32-characters';
const id = '507f1f77bcf86cd799439011';

async function serverTest(callback, session = {}) {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        req.session = session;
        req.session.regenerate = cb => { for (const key of ['userId', 'authEpoch', 'pendingLogin']) delete session[key]; cb(); };
        req.session.save = cb => cb();
        next();
    });
    app.use('/api/auth', router);
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/auth`;
    const post = async (path, body) => {
        const response = await fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        return { status: response.status, body: await response.json() };
    };
    try { await callback(post); } finally { await new Promise(resolve => server.close(resolve)); }
}

test('backup reset requires a saved code, consumes it atomically, changes password and epoch', async t => {
    const original = User.findOneAndUpdate;
    t.after(() => { User.findOneAndUpdate = original; });
    const code = 'A'.repeat(32);
    const hash = backupHash(code);
    let remaining = true;
    User.findOneAndUpdate = async (query, update) => {
        assert.equal(query.username, 'student');
        if (query.backupCodeHashes !== hash || !remaining) return null;
        assert.equal(update.$pull.backupCodeHashes, hash);
        assert.equal(update.$unset.recoveryChallenge, 1);
        assert.equal(update.$unset.loginChallenge, 1);
        assert.match(update.$set.authEpoch, /^[a-f0-9]{32}$/);
        assert.equal(await bcrypt.compare('new-password-123', update.$set.passwordHash), true);
        remaining = false;
        return { _id: id };
    };
    await serverTest(async post => {
        assert.equal((await post('/recover-with-backup', { username: 'student', code: 'B'.repeat(32), password: 'new-password-123' })).status, 400);
        assert.equal((await post('/recover-with-backup', { username: 'student', code, password: 'new-password-123' })).status, 200);
        assert.equal((await post('/recover-with-backup', { username: 'student', code, password: 'new-password-123' })).status, 400);
    });
});

test('email recovery limits attempts and consumes the matching challenge only once', async t => {
    const original = User.findOneAndUpdate;
    const previous = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = secret;
    t.after(() => { User.findOneAndUpdate = original; if (previous === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = previous; });
    const challenge = { id: 'challenge', epoch: null, hash: emailCodeHash('recovery', 'challenge', '012345', secret) };
    let remaining = true;
    let attempts = 0;
    User.findOneAndUpdate = (query, update) => {
        if (update.$inc) {
            assert.equal(query['recoveryChallenge.attempts'].$lt, 5);
            assert.ok(query['recoveryChallenge.expiresAt'].$gt instanceof Date);
            return { select: async () => remaining && attempts++ < 5 ? { _id: id, recoveryChallenge: challenge } : null };
        }
        assert.equal(query['recoveryChallenge.id'], challenge.id);
        if (!remaining || query['recoveryChallenge.hash'] !== challenge.hash) return Promise.resolve(null);
        assert.equal(update.$unset.recoveryChallenge, 1);
        remaining = false;
        return Promise.resolve({ _id: id });
    };
    await serverTest(async post => {
        const body = { email: 'student@example.com', password: 'new-password-123' };
        assert.equal((await post('/recover-with-email-code', { ...body, code: '999999' })).status, 400);
        assert.equal((await post('/recover-with-email-code', { ...body, code: '012345' })).status, 200);
        assert.equal((await post('/recover-with-email-code', { ...body, code: '012345' })).status, 400);
    });
});

test('login verification cannot authenticate without a pending login and consumes a backup code', async t => {
    const original = User.findOneAndUpdate;
    t.after(() => { User.findOneAndUpdate = original; });
    const code = 'C'.repeat(32);
    const session = {};
    const challenge = { id: 'login-challenge', epoch: null };
    User.findOneAndUpdate = (query, update) => {
        if (update.$inc) return { select: async () => ({ _id: id, loginChallenge: challenge }) };
        assert.equal(query['loginChallenge.id'], challenge.id);
        assert.equal(query.backupCodeHashes, backupHash(code));
        assert.equal(update.$pull.backupCodeHashes, backupHash(code));
        assert.equal(update.$unset.loginChallenge, 1);
        return Promise.resolve({ _id: id, username: 'student', email: 'student@example.com', authEpoch: null });
    };
    await serverTest(async post => {
        assert.equal((await post('/verify-login-code', { code })).status, 400);
        assert.equal(session.userId, undefined);
        session.pendingLogin = { userId: id, id: challenge.id };
        assert.equal((await post('/verify-login-code', { code })).status, 200);
        assert.equal(session.userId, id);
        assert.equal(session.pendingLogin, undefined);
    }, session);
});
