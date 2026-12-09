const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
    question: {
        type: String,
        required: true
    },
    options: {
        type: [String],
        required: true,
        validate: {
            validator: (options) => Array.isArray(options) && options.length === 4,
            message: 'Each quiz question must have exactly four options.'
        }
    },
    // The answer key is stored only in MongoDB and is never sent before grading.
    correctAnswer: {
        type: Number,
        required: true,
        min: 0,
        max: 3
    },
    explanation: {
        type: String,
        required: true
    },
    topic: {
        type: String,
        required: true
    }
});

const attemptSchema = new mongoose.Schema({
    answers: [{
        questionId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        selectedOption: {
            type: Number,
            required: true,
            min: 0,
            max: 3
        }
    }],
    correctCount: {
        type: Number,
        required: true
    },
    score: {
        type: Number,
        required: true,
        min: 0,
        max: 100
    },
    overallFeedback: {
        type: String,
        required: true
    },
    topicsToImprove: {
        type: [String],
        default: []
    },
    recommendations: {
        type: [String],
        default: []
    },
    submittedAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

const quizSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 160
    },
    topic: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120
    },
    difficulty: {
        type: String,
        enum: ['easy', 'medium', 'hard'],
        required: true
    },
    sources: [{
        title: { type: String, required: true, maxlength: 240 },
        url: { type: String, required: true, maxlength: 2048 }
    }],
    questions: {
        type: [questionSchema],
        required: true,
        validate: {
            validator: (questions) => Array.isArray(questions) && questions.length > 0,
            message: 'A quiz must contain at least one question.'
        }
    },
    attempts: {
        type: [attemptSchema],
        default: []
    }
}, {
    timestamps: true
});

quizSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Quiz', quizSchema);
