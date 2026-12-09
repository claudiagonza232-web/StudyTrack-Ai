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

    resetPasswordToken: {
        type: String,
        default: null,
        select: false
    },

    resetPasswordExpires: {
        type: Date,
        default: null
    }
},
    {
        timestamps: true
    });

module.exports = mongoose.model('User', userSchema);