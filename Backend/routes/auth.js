const express = require("express");
const bcrypt = require("bcryptjs");

const User = require("../models/User");

const router = express.Router();

router.post('/signup', async (req, res) => {
    try {
        const username = String(req.body?.username || '').trim().toLowerCase();
        const email = String(req.body?.email || '').trim().toLowerCase();
        const password = String(req.body?.password || '');

        if (!/^[a-z0-9_]{3,30}$/.test(username) ||
            !/^\S+@\S+\.\S+$/.test(email) ||
            email.length > 254 ||
            password.length < 8 ||
            password.length > 72) {
            return res.status(400).json({ message: 'Invalid input(username,email,password)' });
        }

        const passwordHash = await bcrypt.hash(password, 10);

        const newUser = await User.create({
            username,
            email,
            passwordHash
        });

        res.status(201).json({
            message: 'User created successfully',
            user: {
                id: newUser._id,
                username: newUser.username,
                email: newUser.email
            }
        });
    } catch (error) {

        if (error.code === 11000) {
            return res.status(400).json({ message: 'Username or email already exists' });
        }

        console.error('Error during signup:', error);
        res.status(500).json({ message: 'Something is going wrong while making the account' });
    }
});

// Login to verify students credentials
router.post('/login', async (req, res) => {
    try {
        const username = String(req.body?.username || '')
            .trim()
            .toLowerCase();
        const password = String(req.body?.password || '');


        if (!username || !password) {
            return res.status(400).json({
                message: 'Please provide your username and password'
            });
        }

        const user = await User.findOne({ username });

        if (!user) {
            return res.status(401).json({ message: 'Invalid username or password' });
        }

        const correctPassword = await bcrypt.compare(
            password,
            user.passwordHash
        );

        if (!correctPassword) {
            return res.status(401).json({ message: 'Invalid username or password' });
        }

        req.session.regenerate((error) => {
            if (error) {
                console.error('Session error:', error);
                return res.status(500).json({ message: 'Something went wrong while logging in' });
            }
            req.session.userId = user._id.toString();

            req.session.save((saveError) => {
                if (saveError) {
                    console.error('Session save error:', saveError);
                    return res.status(500).json({ message: 'Could not save login session' });
                }

                return res.status(200).json({
                    message: 'Login successful',
                    user: {
                        id: user._id,
                        username: user.username,
                        email: user.email
                    }
                });
            });
        });
    }
    catch (error) {
        console.error('Error during login:', error);

        return res.status(500).json({ message: 'Something is going wrong while logging in' });
    }
});

// Get Current Logged-In Student
router.get('/me', async (req, res) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({ message: 'Not logged in, log in please' });
        }

        const user = await User.findById(req.session.userId)
            .select('username email');

        if (!user) {
            return res.status(401).json({ message: 'Please log in again' });

        }
        return res.status(200).json({ message: 'User is logged in', user: user });

    } catch (error) {
        console.error('Session error:', error);

        return res.status(500).json({ message: 'Something went wrong' });
    }
});

router.post('/logout', (req, res) => {

    req.session.destroy((error) => {
        if (error) {
            console.error('Logout error:', error);
            return res.status(500).json({ message: 'Something went wrong during logout' });
        }
        res.clearCookie('connect.sid', { path: '/' })

        return res.status(200).json({ message: 'Logout successfully' });
    });
});
module.exports = router;