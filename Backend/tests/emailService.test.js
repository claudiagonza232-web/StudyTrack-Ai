const test = require('node:test');
const assert = require('node:assert/strict');
const { getEmailSettings, sendEmail } = require('../services/emailService');

const settings = { provider: 'resend', apiKey: 'mock-key', from: 'MindVault <sender@example.com>' };
const message = { to: 'student@example.com', subject: 'Test', text: 'test' };

test('provider selection preserves SMTP and validates Resend credentials', () => {
    assert.equal(getEmailSettings({ EMAIL_PROVIDER: 'resend' }), null);
    assert.deepEqual(getEmailSettings({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: settings.apiKey, PASSWORD_RESET_FROM: settings.from }), settings);
    assert.equal(getEmailSettings({ SMTP_HOST: 'smtp.example.com', SMTP_USER: 'user', SMTP_PASS: 'pass' }).provider, 'smtp');
    assert.equal(getEmailSettings({ EMAIL_PROVIDER: 'unknown' }), null);
});

test('Resend sends via HTTPS and reports accepted message ID', async (t) => {
    t.mock.method(global, 'fetch', async (url, options) => {
        assert.equal(url, 'https://api.resend.com/emails');
        assert.equal(options.headers.Authorization, 'Bearer mock-key');
        assert.deepEqual(JSON.parse(options.body), { from: settings.from, to: [message.to], subject: message.subject, text: message.text });
        return new Response(JSON.stringify({ id: 'test-id' }), { status: 200 });
    });
    assert.equal(await sendEmail(settings, message), 'test-id');
});

test('Resend rejection is not treated as successful delivery', async (t) => {
    t.mock.method(global, 'fetch', async () => new Response('{}', { status: 403 }));
    await assert.rejects(sendEmail(settings, message), { status: 403 });
});
