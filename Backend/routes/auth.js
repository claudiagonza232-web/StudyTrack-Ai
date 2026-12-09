const express = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const User = require('../models/User');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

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

        // Regenerate the session ID after authentication to prevent session fixation.
        req.session.regenerate((regenerateError) => {
            if (regenerateError) {
                console.error('Session regeneration failed:', regenerateError.name);
                return res.status(500).json({ message: 'Unable to start your login session.' });
            }

            req.session.userId = user._id.toString();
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

// Password reset rate limiter
const resetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
        message: 'Too many requests. Please try again later.'
    }
});

// Email configuration
const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
    }
});

// Forgot Password
router.post('/forgot-password', resetLimiter, async (req, res) => {
    const message =
        'If an account exists, a reset link will be sent to your email.';

    try {
        const email = String(req.body?.email || '')
            .trim()
            .toLowerCase();

        if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) {
            return res.status(400).json({
                message: 'Please provide a valid email.'
            });
        }

        const user = await User.findOne({ email });

        if (!user) {
            return res.json({ message });
        }

        const token = crypto.randomBytes(32).toString('hex');

        user.resetPasswordToken = crypto
            .createHash('sha256')
            .update(token)
            .digest('hex');

        user.resetPasswordExpires =
            new Date(Date.now() + 30 * 60 * 1000);

        await user.save();

        const resetLink = new URL(
            '/reset-password.html',
            process.env.APP_URL
        );

        resetLink.searchParams.set('token', token);

        await transporter.sendMail({
            from: process.env.SMTP_USER,
            to: user.email,
            subject: 'MindVault Password Reset',
            text: `You requested a password reset.

Reset your password here:
${resetLink.toString()}

This link expires in 30 minutes.

If you did not request this, ignore this email.`
        });

        return res.json({ message });

    } catch (error) {
        console.error('Password reset request failed:', error.name);
        return res.json({ message });
    }
});

// Reset Password
router.post('/reset-password', resetLimiter, async (req, res) => {
    try {
        const { token, password } = req.body || {};

        if (
            typeof token !== 'string' ||
            !/^[a-f0-9]{64}$/.test(token) ||
            typeof password !== 'string' ||
            password.length < 8 ||
            Buffer.byteLength(password, 'utf8') > 72
        ) {
            return res.status(400).json({
                message: 'Invalid token or password.'
            });
        }

        const hashedToken = crypto
            .createHash('sha256')
            .update(token)
            .digest('hex');

        const passwordHash = await bcrypt.hash(password, 12);

        const user = await User.findOneAndUpdate(
            {
                resetPasswordToken: hashedToken,
                resetPasswordExpires: { $gt: new Date() }
            },
            {
                $set: {
                    passwordHash,
                    resetPasswordToken: null,
                    resetPasswordExpires: null
                }
            }
        );

        if (!user) {
            return res.status(400).json({
                message: 'Invalid or expired reset link.'
            });
        }

        return res.json({
            message: 'Password reset successfully.'
        });

    } catch (error) {
        console.error('Password reset failed:', error.name);

        return res.status(500).json({
            message: 'Unable to reset your password.'
        });
    }
});

module.exports = router;