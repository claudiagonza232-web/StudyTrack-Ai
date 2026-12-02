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
        return res.status(400).json({ message: 'Invalid input(username,email,password)'});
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

module.exports = router;
    