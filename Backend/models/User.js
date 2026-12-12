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

    backupCodeHashes: { type: [String], default: [], select: false },
    recoveryChallenge: { type: mongoose.Schema.Types.Mixed, select: false },
    recoveryRequestedAt: { type: Date, select: false },
    loginChallenge: { type: mongoose.Schema.Types.Mixed, select: false },
    loginCodeRequestedAt: { type: Date, select: false },
    authEpoch: { type: String, default: null },

    passwordResetExpiresAt: {
        type: Date,
        select: false
    }

}, {
    timestamps: true
});

module.exports = mongoose.model('User', userSchema);


