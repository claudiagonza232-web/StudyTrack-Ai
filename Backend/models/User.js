const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({

    username: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true
    },

    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true
    },

    passwordHash: {
        type: String,
        required: true
    },

    passwordResetTokenHash: {
        type: String,
        unique: true,
        sparse: true,
        select: false
    },

    passwordResetExpiresAt: {
        type: Date,
        select: false
    }
},
    {
        timestamps: true
    });

module.exports = mongoose.model('User', userSchema);
