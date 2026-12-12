const test = require('node:test');
const assert = require('node:assert/strict');
const { makeBackupCodes, backupHash, makeEmailCode, emailCodeHash } = require('../services/recoveryCodes');

test('backup codes contain 128 random bits, are unique and normalize case and hyphens', () => {
    const codes = makeBackupCodes();
    assert.equal(codes.length, 8);
    assert.equal(new Set(codes).size, 8);
    for (const code of codes) {
        assert.match(code, /^[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/);
        assert.match(backupHash(code), /^[a-f0-9]{64}$/);
        assert.equal(backupHash(code), backupHash(code.toLowerCase().replace(/-/g, '')));
        assert.notEqual(backupHash(code), code);
    }
    assert.equal(backupHash('123456'), null);
    assert.equal(backupHash(null), null);
});

test('email codes are six digits including leading zeroes; hashes are challenge and purpose bound', () => {
    const secret = 'test-secret-for-code-hashing-32-characters';
    for (let i = 0; i < 100; i++) assert.match(makeEmailCode(), /^\d{6}$/);
    const hash = emailCodeHash('recovery', 'challenge1', '012345', secret);
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.equal(hash, emailCodeHash('recovery', 'challenge1', '012345', secret));
    assert.notEqual(hash, emailCodeHash('login', 'challenge1', '012345', secret));
    assert.notEqual(hash, emailCodeHash('recovery', 'challenge2', '012345', secret));
    assert.notEqual(hash, emailCodeHash('recovery', 'challenge1', '012346', secret));
    assert.throws(() => emailCodeHash('login', 'id', '012345', 'short'));
});
