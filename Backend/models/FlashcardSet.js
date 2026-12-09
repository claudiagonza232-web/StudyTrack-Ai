const mongoose = require('mongoose');

const sourceSchema = new mongoose.Schema({
    title: { type: String, required: true, maxlength: 240 },
    url: { type: String, required: true, maxlength: 2048 }
}, { _id: false });

const flashcardSchema = new mongoose.Schema({
    question: { type: String, required: true, maxlength: 600 },
    answer: { type: String, required: true, maxlength: 1200 }
}, { _id: false });

const flashcardSetSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    topic: { type: String, required: true, trim: true, maxlength: 120 },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], required: true },
    cardCount: { type: Number, required: true, min: 1, max: 15 },
    cards: { type: [flashcardSchema], required: true },
    sources: { type: [sourceSchema], default: [] }
}, { timestamps: true });

flashcardSetSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('FlashcardSet', flashcardSetSchema);
