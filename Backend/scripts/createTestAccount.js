/**
 * Create or reset the course demonstration account.
 * Run from Backend with: npm run seed:test-account
 * This intentionally uses the course-required weak password and should only
 * be run against a development/demo database, never a production user database.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

const TEST_USERNAME = 'test';
const TEST_EMAIL = 'test@studytrack.local';
const TEST_PASSWORD = 'test';

async function createTestAccount() {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error('MONGO_URI is missing. Configure Backend/.env first.');
        }

        await mongoose.connect(process.env.MONGO_URI, {
            dbName: process.env.DB_NAME || 'studytrack'
        });

        const existingUser = await User.findOne({ username: TEST_USERNAME });
        const passwordHash = await bcrypt.hash(TEST_PASSWORD, 12);

        if (existingUser) {
            existingUser.passwordHash = passwordHash;
            await existingUser.save();
            console.log('Existing test account password has been reset.');
        } else {
            const emailInUse = await User.findOne({ email: TEST_EMAIL });
            if (emailInUse) {
                throw new Error(`${TEST_EMAIL} is already used by another account. Choose a different demo email in the seed script.`);
            }

            await User.create({
                username: TEST_USERNAME,
                email: TEST_EMAIL,
                passwordHash
            });
            console.log('Course test account created successfully.');
        }

        console.log('Username: test');
        console.log('Password: test');
    } finally {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect();
        }
    }
}

if (require.main === module) {
    createTestAccount().catch((error) => {
        console.error('Unable to create the course test account:', error.message);
        process.exitCode = 1;
    });
}

module.exports = { createTestAccount };
