const express = require('express');
const bcrypt = require('bcryptjs');
const { getEmailSettings, sendEmail } = require('../services/emailService');
const { createHash, randomBytes } = require('node:crypto');
const { rateLimit } = require('express-rate-limit');
const User = require('../models/User');
const { CODE_TTL_MS, CODE_COOLDOWN_MS, MAX_ATTEMPTS, makeBackupCodes, backupHash, makeEmailCode, emailCodeHash } = require('../services/recoveryCodes');

const router = express.Router();

const signupLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many signup attempts. Please try again later.' }
});

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many login attempts. Please wait 15 minutes and try again.' }
});

const passwordResetRequestLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many password reset requests. Please try again later.' }
});

const passwordResetSubmitLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many password reset attempts. Please request a new link later.' }
});

const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

function hashPasswordResetToken(token) {
    return createHash('sha256').update(token).digest('hex');
}

function getPasswordResetEmailSettings() {
    const emailSettings = getEmailSettings();
    const configuredBaseUrl = (
        process.env.APP_URL || process.env.APP_BASE_URL || ''
    ).trim();
    if (!emailSettings || !configuredBaseUrl) return null;

    try {
        const baseUrl = new URL(configuredBaseUrl);
        const isLocal = ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].includes(baseUrl.hostname);
        if (
            !['http:', 'https:'].includes(baseUrl.protocol) ||
            baseUrl.username || baseUrl.password ||
            (process.env.NODE_ENV === 'production' &&
                (baseUrl.protocol !== 'https:' || isLocal))
        ) return null;
        return { ...emailSettings, baseUrl: baseUrl.origin };
    } catch {
        return null;
    }
}

async function sendPasswordResetEmail({ to, resetUrl, ...settings }) {
    const safeUrl = resetUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;');
    await sendEmail(settings, {
        to,
        subject: 'Reset your MindVault password',
        text: `Use this link to reset your MindVault password within 30 minutes:\n\n${resetUrl}\n\nIf you did not request a password reset, you can ignore this email.`,
        html: `<h1>MindVault</h1><p>Reset your password within 30 minutes:</p><p><a href="${safeUrl}" style="background:#0866dc;color:white;padding:12px 20px;border-radius:6px;display:inline-block;text-decoration:none">Reset My Password</a></p><p>If the button does not work, copy this link:</p><p>${safeUrl}</p><p>If you did not request a password reset, ignore this email.</p>`
    });
    console.log('[Password Reset] Email accepted by provider:', settings.provider);
}

router.post('/signup', signupLimiter, async (req, res) => {
    try {
        const username = String(req.body?.username || '').trim().toLowerCase();
        const email = String(req.body?.email || '').trim().toLowerCase();
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        const passwordBytes = Buffer.byteLength(password, 'utf8');

        if (
            !/^[a-z0-9_]{3,30}$/.test(username) ||
            !/^\S+@\S+\.\S+$/.test(email) ||
            email.length > 254 ||
            password.length < 8 ||
            passwordBytes > 72
        ) {
            return res.status(400).json({
                message: 'Use a 3–30 character username (letters, numbers, underscores), a valid email, and a password of at least 8 characters and no more than 72 UTF-8 bytes.'
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const newUser = await User.create({ username, email, passwordHash });

        return res.status(201).json({
            message: 'Account created successfully. Please log in.',
            user: {
                id: newUser._id.toString(),
                username: newUser.username,
                email: newUser.email
            }
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ message: 'That username or email is already registered.' });
        }

        console.error('Signup failed:', error.name || 'UnknownError');
        return res.status(500).json({ message: 'Something went wrong while creating your account.' });
    }
});

router.post('/login', loginLimiter, async (req, res) => {
    try {
        const username = String(req.body?.username || '').trim().toLowerCase();
        const password = typeof req.body?.password === 'string' ? req.body.password : '';

        if (!username || !password || Buffer.byteLength(password, 'utf8') > 72) {
            return res.status(400).json({ message: 'Please provide a valid username and password.' });
        }

        const user = await User.findOne({ username });
        if (!user) {
            return res.status(401).json({ message: 'Invalid username or password.' });
        }

        const passwordMatches = await bcrypt.compare(password, user.passwordHash);
        if (!passwordMatches) {
            return res.status(401).json({ message: 'Invalid username or password.' });
        }

        if (process.env.EMAIL_LOGIN_VERIFICATION === 'true') {
            return await beginEmailLogin(req, res, user);
        }

        // Regenerate the session ID after authentication to prevent session fixation.
        req.session.regenerate((regenerateError) => {
            if (regenerateError) {
                console.error('Session regeneration failed:', regenerateError.name);
                return res.status(500).json({ message: 'Unable to start your login session.' });
            }

            req.session.userId = user._id.toString();
            req.session.authEpoch = user.authEpoch || null;
            req.session.save((saveError) => {
                if (saveError) {
                    console.error('Session save failed:', saveError.name);
                    return res.status(500).json({ message: 'Unable to save your login session.' });
                }

                return res.status(200).json({
                    message: 'Login successful.',
                    user: {
                        id: user._id.toString(),
                        username: user.username,
                        email: user.email
                    }
                });
            });
        });
    } catch (error) {
        console.error('Login failed:', error.name || 'UnknownError');
        return res.status(500).json({ message: 'Something went wrong while logging in.' });
    }
});

router.post('/forgot-password', passwordResetRequestLimiter, async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) {
        return res.status(400).json({ message: 'Enter a valid email address.' });
    }

    const emailSettings = getPasswordResetEmailSettings();
    if (!emailSettings) {
        return res.status(503).json({
            message: 'Password reset email is not configured on this server. Contact the administrator.'
        });
    }

    try {
        const user = await User.findOne({ email });
        if (user) {
            const token = randomBytes(32).toString('hex');
            const tokenHash = hashPasswordResetToken(token);
            user.passwordResetTokenHash = tokenHash;
            user.passwordResetExpiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
            await user.save();

            const resetUrl = new URL('/reset-password.html', emailSettings.baseUrl);
            resetUrl.searchParams.set('token', token);

            try {
                await sendPasswordResetEmail({
                    ...emailSettings,
                    to: user.email,
                    resetUrl: resetUrl.toString()
                });
            } catch (error) {
                try {
                    await User.updateOne(
                        { _id: user._id, passwordResetTokenHash: tokenHash },
                        { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } }
                    );
                } catch (cleanupError) {
                    console.error('Password reset token cleanup failed:', cleanupError?.name || 'UnknownError');
                }
                console.error('[Password Reset] Email delivery failed:', {
                    provider: emailSettings.provider,
                    name: error?.name || 'UnknownError',
                    code: error?.code,
                    status: error?.status || error?.responseCode
                });
            }
        }

        // Keep the response the same whether or not the email belongs to an account.
        return res.status(200).json({
            message: 'If an account exists, a password reset link will be sent to your email.'
        });
    } catch (error) {
        console.error('Password reset request failed:', error?.name || 'UnknownError');
        return res.status(500).json({ message: 'Unable to process the password reset request.' });
    }
});

router.post('/reset-password', passwordResetSubmitLimiter, async (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!/^[a-f0-9]{64}$/i.test(token)) {
        return res.status(400).json({ message: 'This password reset link is invalid or expired. Request a new link.' });
    }
    if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
        return res.status(400).json({
            message: 'Password must be at least 8 characters and no more than 72 UTF-8 bytes.'
        });
    }

    try {
        const passwordHash = await bcrypt.hash(password, 12);
        const user = await User.findOneAndUpdate(
            {
                passwordResetTokenHash: hashPasswordResetToken(token),
                passwordResetExpiresAt: { $gt: new Date() }
            },
            {
                $set: { passwordHash, authEpoch: randomBytes(16).toString('hex') },
                $unset: resetArtifacts
            },
            { returnDocument: 'before' }
        );

        if (!user) {
            return res.status(400).json({ message: 'This password reset link is invalid or expired. Request a new link.' });
        }

        return res.status(200).json({ message: 'Password reset successfully. Please log in.' });
    } catch (error) {
        console.error('Password reset failed:', error?.name || 'UnknownError');
        return res.status(500).json({ message: 'Unable to reset your password right now.' });
    }
});


const resetArtifacts = { passwordResetTokenHash: 1, passwordResetExpiresAt: 1, recoveryChallenge: 1, loginChallenge: 1 };
const backupLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false, message: { message: 'Too many recovery attempts. Try again later.' } });
const invalidCode = 'Invalid or expired code. Check your details or request a new code.';
const validPassword = password => typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password, 'utf8') <= 72;
const validUsername = username => /^[a-z0-9_]{3,30}$/.test(username);
const validEmail = email => email.length <= 254 && /^\S+@\S+\.\S+$/.test(email);
const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const sixDigits = value => typeof value === 'string' && /^\d{6}$/.test(value);
const regenerate = req => new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
const saveSession = req => new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));

function issueChallenge(purpose, user) {
    const id = randomBytes(16).toString('hex');
    const code = makeEmailCode();
    return { code, challenge: { id, hash: emailCodeHash(purpose, id, code), attempts: 0, expiresAt: new Date(Date.now() + CODE_TTL_MS), epoch: user.authEpoch || null } };
}

function cooldown(field) {
    return { $or: [{ [field]: { $exists: false } }, { [field]: { $lte: new Date(Date.now() - CODE_COOLDOWN_MS) } }] };
}

async function emailCode(settings, to, code, purpose) {
    await sendEmail(settings, { to, subject: `MindVault ${purpose} code`, text: `Your MindVault ${purpose} code is ${code}. It expires in 10 minutes. Do not share it. If you did not request this, ignore this email.` });
}

// A signed-in user must re-enter their password to replace the backup codes.
router.post('/backup-codes', backupLimiter, async (req, res) => {
    if (!req.session?.userId) return res.status(401).json({ message: 'Please log in first.' });
    try {
        const password = req.body?.password;
        const user = await User.findById(req.session.userId);
        if (!validPassword(password) || !user || !await bcrypt.compare(password, user.passwordHash)) {
            return res.status(401).json({ message: 'Incorrect password.' });
        }
        const codes = makeBackupCodes();
        const result = await User.updateOne({ _id: user._id, passwordHash: user.passwordHash, authEpoch: user.authEpoch || null }, { $set: { backupCodeHashes: codes.map(backupHash) } });
        if (!result.matchedCount) return res.status(409).json({ message: 'Account changed. Log in again.' });
        res.set('Cache-Control', 'no-store');
        return res.json({ codes });
    } catch (error) {
        console.error('Backup code generation failed:', error.name);
        return res.status(500).json({ message: 'Unable to generate backup codes.' });
    }
});

router.post('/recover-with-backup', passwordResetSubmitLimiter, async (req, res) => {
    const username = normalize(req.body?.username);
    const hash = backupHash(req.body?.code);
    const password = req.body?.password;
    if (!validUsername(username) || !hash || !validPassword(password)) return res.status(400).json({ message: 'Enter your username, a valid backup code and a new password (8–72 UTF-8 bytes maximum).' });
    try {
        const passwordHash = await bcrypt.hash(password, 12);
        // Match and remove the code in the same atomic operation; it cannot be reused.
        const user = await User.findOneAndUpdate({ username, backupCodeHashes: hash }, {
            $set: { passwordHash, authEpoch: randomBytes(16).toString('hex') },
            $pull: { backupCodeHashes: hash }, $unset: resetArtifacts
        }, { returnDocument: 'before' });
        if (!user) return res.status(400).json({ message: invalidCode });
        return res.json({ message: 'Password reset successfully. Please log in.' });
    } catch (error) {
        console.error('Backup recovery failed:', error.name);
        return res.status(500).json({ message: 'Unable to reset your password.' });
    }
});

router.post('/request-recovery-code', passwordResetRequestLimiter, async (req, res) => {
    const email = normalize(req.body?.email);
    if (!validEmail(email)) return res.status(400).json({ message: 'Enter a valid email.' });
    const settings = getEmailSettings();
    if (!settings) return res.status(503).json({ message: 'Email recovery is unavailable. Try a saved backup code.' });
    try {
        const user = await User.findOne({ email });
        if (user) {
            const { code, challenge } = issueChallenge('recovery', user);
            const issued = await User.findOneAndUpdate({ _id: user._id, authEpoch: user.authEpoch || null, ...cooldown('recoveryRequestedAt') }, { $set: { recoveryChallenge: challenge, recoveryRequestedAt: new Date() } });
            if (issued) {
                try {
                    await emailCode(settings, user.email, code, 'password recovery');
                    console.log('[Recovery Code] Email accepted by provider:', settings.provider);
                } catch (error) {
                    await User.updateOne({ _id: user._id, 'recoveryChallenge.id': challenge.id }, { $unset: { recoveryChallenge: 1 } });
                    console.error('[Recovery Code] Email failed:', error.name, error.status || error.code);
                }
            }
        }
        return res.json({ message: 'If the account exists and delivery succeeds, a code will arrive. Check spam or use a saved backup code.' });
    } catch (error) {
        console.error('Recovery request failed:', error.name);
        return res.status(500).json({ message: 'Unable to request a recovery code.' });
    }
});

router.post('/recover-with-email-code', passwordResetSubmitLimiter, async (req, res) => {
    const email = normalize(req.body?.email);
    const { code, password } = req.body || {};
    if (!validEmail(email) || !sixDigits(code) || !validPassword(password)) return res.status(400).json({ message: 'Enter your email, six-digit code and a valid new password.' });
    try {
        // Count every attempt atomically, even from different clients.
        const attempted = await User.findOneAndUpdate({ email, 'recoveryChallenge.expiresAt': { $gt: new Date() }, 'recoveryChallenge.attempts': { $lt: MAX_ATTEMPTS } }, { $inc: { 'recoveryChallenge.attempts': 1 } }, { returnDocument: 'before' }).select('+recoveryChallenge');
        if (!attempted) return res.status(400).json({ message: invalidCode });
        const challenge = attempted.recoveryChallenge;
        const hash = emailCodeHash('recovery', challenge.id, code);
        const passwordHash = await bcrypt.hash(password, 12);
        const user = await User.findOneAndUpdate({ _id: attempted._id, authEpoch: challenge.epoch, 'recoveryChallenge.id': challenge.id, 'recoveryChallenge.hash': hash, 'recoveryChallenge.expiresAt': { $gt: new Date() } }, { $set: { passwordHash, authEpoch: randomBytes(16).toString('hex') }, $unset: resetArtifacts }, { returnDocument: 'before' });
        if (!user) return res.status(400).json({ message: invalidCode });
        return res.json({ message: 'Password reset successfully. Please log in.' });
    } catch (error) {
        console.error('Email code recovery failed:', error.name);
        return res.status(500).json({ message: 'Unable to reset your password.' });
    }
});

// Optional email login challenge. Never grants an authenticated session until a code is consumed.
async function beginEmailLogin(req, res, user) {
    const { code, challenge } = issueChallenge('login', user);
    const issued = await User.findOneAndUpdate({ _id: user._id, passwordHash: user.passwordHash, authEpoch: user.authEpoch || null, ...cooldown('loginCodeRequestedAt') }, { $set: { loginChallenge: challenge, loginCodeRequestedAt: new Date() } });
    if (!issued) return res.status(429).json({ message: 'Please wait one minute before starting another login.' });
    await regenerate(req);
    req.session.pendingLogin = { userId: user._id.toString(), id: challenge.id };
    await saveSession(req);
    let emailSent = false;
    const settings = getEmailSettings();
    if (settings) {
        try {
            await emailCode(settings, user.email, code, 'login verification');
            emailSent = true;
        } catch (error) {
            console.error('[Login Code] Email failed:', error.name, error.status || error.code);
        }
    }
    return res.status(202).json({ requiresVerification: true, message: emailSent ? 'Check your email for the login code or use a saved backup code.' : 'Email could not be sent. Use a saved backup code or try again later.' });
}

router.post('/verify-login-code', passwordResetSubmitLimiter, async (req, res) => {
    const pending = req.session?.pendingLogin;
    const code = req.body?.code;
    const backup = backupHash(code);
    if (!pending || (!sixDigits(code) && !backup)) return res.status(400).json({ message: 'Start a login and enter a valid code.' });
    try {
        const attempted = await User.findOneAndUpdate({ _id: pending.userId, 'loginChallenge.id': pending.id, 'loginChallenge.expiresAt': { $gt: new Date() }, 'loginChallenge.attempts': { $lt: MAX_ATTEMPTS } }, { $inc: { 'loginChallenge.attempts': 1 } }, { returnDocument: 'before' }).select('+loginChallenge');
        if (!attempted) return res.status(400).json({ message: invalidCode });
        const challenge = attempted.loginChallenge;
        const query = { _id: pending.userId, authEpoch: challenge.epoch, 'loginChallenge.id': pending.id, 'loginChallenge.expiresAt': { $gt: new Date() } };
        const update = { $unset: { loginChallenge: 1 } };
        if (backup) {
            query.backupCodeHashes = backup;
            update.$pull = { backupCodeHashes: backup };
        } else {
            query['loginChallenge.hash'] = emailCodeHash('login', pending.id, code);
        }
        const user = await User.findOneAndUpdate(query, update, { returnDocument: 'before' });
        if (!user) return res.status(400).json({ message: invalidCode });
        await regenerate(req);
        req.session.userId = user._id.toString();
        req.session.authEpoch = user.authEpoch || null;
        await saveSession(req);
        return res.json({ message: 'Login successful.', user: { id: user._id.toString(), username: user.username, email: user.email } });
    } catch (error) {
        console.error('Login verification failed:', error.name);
        return res.status(500).json({ message: 'Unable to verify your login.' });
    }
});

router.get('/me', async (req, res) => {
    try {
        if (!req.session?.userId) {
            return res.status(401).json({ message: 'You are not logged in.' });
        }

        const user = await User.findById(req.session.userId).select('username email');
        if (!user) {
            req.session.destroy(() => { });
            return res.status(401).json({ message: 'Your account could not be found. Please log in again.' });
        }

        return res.status(200).json({
            message: 'User is logged in.',
            user: {
                id: user._id.toString(),
                username: user.username,
                email: user.email
            }
        });
    } catch (error) {
        console.error('Current-user lookup failed:', error.name || 'UnknownError');
        return res.status(500).json({ message: 'Unable to verify your login session.' });
    }
});

router.post('/logout', (req, res) => {
    if (!req.session) {
        res.clearCookie('studytrack.sid', { path: '/' });
        return res.status(200).json({ message: 'Logged out.' });
    }

    req.session.destroy((error) => {
        if (error) {
            console.error('Logout failed:', error.name || 'UnknownError');
            return res.status(500).json({ message: 'Something went wrong while logging out.' });
        }

        res.clearCookie('studytrack.sid', { path: '/' });
        return res.status(200).json({ message: 'Logged out.' });
    });
});

module.exports = router;
