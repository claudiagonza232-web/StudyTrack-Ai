const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const express = require('express');
const mongoose = require('mongoose');

const User = require('../models/User');
const Quiz = require('../models/Quiz');
const authRoutes = require('../routes/auth');
const aiRoutes = require('../routes/ai');

const TEST_USER_ID = '507f1f77bcf86cd799439011';
const nativeFetch = global.fetch;

const emailEnvironment = {
    EMAIL_PROVIDER: 'smtp',
    APP_URL: 'https://mindvault.example.com',
    NODE_ENV: 'test',
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '587',
    SMTP_USER: 'no-reply@example.com',
    SMTP_PASS: 'test-password'
};

async function withTestServer(callback) {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        req.session = { userId: TEST_USER_ID };
        next();
    });

    app.use('/api/auth', authRoutes);
    app.use('/api/ai', aiRoutes);

    const server = app.listen(0, '127.0.0.1');

    await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });

    try {
        const address = server.address();
        await callback(`http://127.0.0.1:${address.port}`);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) =>
                error ? reject(error) : resolve()
            );
        });
    }
}

async function requestJson(url, body) {
    const response = await nativeFetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined
            ? {}
            : { 'Content-Type': 'application/json' },
        body: body === undefined
            ? undefined
            : JSON.stringify(body)
    });

    return {
        status: response.status,
        body: await response.json()
    };
}

async function withEnvironment(values, callback) {
    const previousValues = new Map(
        Object.keys(values).map((key) => [key, process.env[key]])
    );

    for (const [key, value] of Object.entries(values)) {
        process.env[key] = value;
    }

    try {
        return await callback();
    } finally {
        for (const [key, value] of previousValues) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    }
}

test('password reset sends a hashed, expiring token and does not reveal whether an account exists', async () => {
    const originalFindOne = User.findOne;
    const originalCreateTransport = nodemailer.createTransport;

    let findCount = 0;
    let emailRequest;
    let savedUser;
    let emailCount = 0;

    User.findOne = async () => {
        findCount += 1;

        if (findCount > 1) return null;

        savedUser = {
            _id: new mongoose.Types.ObjectId(TEST_USER_ID),
            email: 'student@example.com',
            async save() { }
        };

        return savedUser;
    };

    nodemailer.createTransport = () => ({
        async sendMail(message) {
            emailRequest = message;
            emailCount += 1;
            return { messageId: 'test-message', accepted: [message.to] };
        }
    });

    try {
        await withEnvironment(emailEnvironment, async () =>
            withTestServer(async (baseUrl) => {
                const beforeRequest = Date.now();

                const existingAccount = await requestJson(
                    `${baseUrl}/api/auth/forgot-password`,
                    { email: 'student@example.com' }
                );

                const nonexistentAccount = await requestJson(
                    `${baseUrl}/api/auth/forgot-password`,
                    { email: 'nobody@example.com' }
                );

                assert.equal(existingAccount.status, 200);
                assert.equal(nonexistentAccount.status, 200);

                assert.deepEqual(
                    existingAccount.body,
                    nonexistentAccount.body
                );

                assert.ok(emailRequest);
                assert.equal(emailCount, 1);
                assert.equal(
                    emailRequest.from,
                    'no-reply@example.com'
                );

                assert.equal(
                    emailRequest.to,
                    'student@example.com'
                );

                const resetLink = emailRequest.text.match(
                    /https:\/\/mindvault\.example\.com\/reset-password\.html\?token=([a-f0-9]{64})/
                );

                assert.ok(resetLink);

                const rawToken = resetLink[1];

                const expectedHash = createHash('sha256')
                    .update(rawToken)
                    .digest('hex');

                assert.equal(
                    savedUser.passwordResetTokenHash,
                    expectedHash
                );

                assert.ok(
                    savedUser.passwordResetExpiresAt.getTime() >=
                    beforeRequest + 29 * 60 * 1000
                );

                assert.ok(
                    savedUser.passwordResetExpiresAt.getTime() <=
                    Date.now() + 30 * 60 * 1000
                );

                assert.equal(
                    JSON.stringify(existingAccount.body)
                        .includes(rawToken),
                    false
                );
            })
        );
    } finally {
        User.findOne = originalFindOne;
        nodemailer.createTransport = originalCreateTransport;
    }
});

test('password reset clears its token if email delivery fails', async () => {
    const originalFindOne = User.findOne;
    const originalUpdateOne = User.updateOne;
    const originalCreateTransport = nodemailer.createTransport;
    const originalConsoleError = console.error;

    let cleanup;

    const user = {
        _id: new mongoose.Types.ObjectId(TEST_USER_ID),
        email: 'student@example.com',
        async save() { }
    };

    User.findOne = async () => user;

    User.updateOne = async (query, update) => {
        cleanup = { query, update };
    };

    nodemailer.createTransport = () => ({
        async sendMail() {
            throw new Error('Simulated SMTP delivery failure');
        }
    });

    console.error = () => { };

    try {
        await withEnvironment(emailEnvironment, async () =>
            withTestServer(async (baseUrl) => {
                const response = await requestJson(
                    `${baseUrl}/api/auth/forgot-password`,
                    { email: 'student@example.com' }
                );

                assert.equal(response.status, 200);
                assert.ok(cleanup);

                assert.equal(
                    cleanup.query.passwordResetTokenHash,
                    user.passwordResetTokenHash
                );

                assert.deepEqual(cleanup.update.$unset, {
                    passwordResetTokenHash: 1,
                    passwordResetExpiresAt: 1
                });
            })
        );
    } finally {
        User.findOne = originalFindOne;
        User.updateOne = originalUpdateOne;
        nodemailer.createTransport = originalCreateTransport;
        console.error = originalConsoleError;
    }
});

test('password reset atomically consumes a valid token and rejects reuse', async () => {
    const originalFindOneAndUpdate = User.findOneAndUpdate;

    const token = 'a'.repeat(64);

    const tokenHash = createHash('sha256')
        .update(token)
        .digest('hex');

    let tokenConsumed = false;
    let updateQuery;
    let consumedUpdate;

    User.findOneAndUpdate = async (query, update) => {
        updateQuery = query;

        if (tokenConsumed) return null;

        tokenConsumed = true;
        consumedUpdate = update;

        return {
            _id: new mongoose.Types.ObjectId(TEST_USER_ID)
        };
    };

    try {
        await withTestServer(async (baseUrl) => {
            const validReset = await requestJson(
                `${baseUrl}/api/auth/reset-password`,
                {
                    token,
                    password: 'safe-new-password'
                }
            );

            const reusedReset = await requestJson(
                `${baseUrl}/api/auth/reset-password`,
                {
                    token,
                    password: 'another-new-password'
                }
            );

            assert.equal(validReset.status, 200);
            assert.equal(reusedReset.status, 400);

            assert.equal(
                updateQuery.passwordResetTokenHash,
                tokenHash
            );

            assert.ok(
                updateQuery.passwordResetExpiresAt.$gt instanceof Date
            );

            assert.equal(
                await bcrypt.compare(
                    'safe-new-password',
                    consumedUpdate.$set.passwordHash
                ),
                true
            );

            assert.deepEqual(consumedUpdate.$unset, {
                passwordResetTokenHash: 1,
                passwordResetExpiresAt: 1,
                recoveryChallenge: 1,
                loginChallenge: 1
            });
            assert.match(consumedUpdate.$set.authEpoch, /^[a-f0-9]{32}$/);
        });
    } finally {
        User.findOneAndUpdate = originalFindOneAndUpdate;
    }
});

test('quiz history endpoint returns recent attempts and the best score for the signed-in user', async () => {
    const originalAggregate = Quiz.aggregate;
    const submittedAt = new Date('2026-12-01T12:00:00.000Z');

    let capturedPipeline;

    Quiz.aggregate = async (pipeline) => {
        capturedPipeline = pipeline;

        return [{
            attempts: [{
                topic: 'Database Systems',
                difficulty: 'medium',
                score: 80,
                correctCount: 4,
                totalQuestions: 5,
                submittedAt
            }],
            bestScore: [{ score: 100 }]
        }];
    };

    try {
        await withTestServer(async (baseUrl) => {
            const response = await requestJson(
                `${baseUrl}/api/ai/quizzes/history`
            );

            assert.equal(response.status, 200);

            assert.deepEqual(response.body, {
                success: true,
                attempts: [{
                    topic: 'Database Systems',
                    difficulty: 'medium',
                    score: 80,
                    correctCount: 4,
                    totalQuestions: 5,
                    submittedAt: submittedAt.toISOString()
                }],
                bestScore: 100
            });

            assert.equal(
                capturedPipeline[0].$match.userId.toString(),
                TEST_USER_ID
            );

            assert.equal(
                capturedPipeline[2].$facet.attempts[1].$limit,
                100
            );
        });
    } finally {
        Quiz.aggregate = originalAggregate;
    }
});

