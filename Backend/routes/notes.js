const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const { PDFParse } = require('pdf-parse');
const Note = require('../models/Note');

const router = express.Router();
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_NOTE_CHARS = 120000;

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0, parts: 1, fieldNameSize: 100 },
    fileFilter: (_req, file, callback) => {
        const extension = file.originalname.toLowerCase().split('.').pop();
        const isText = ['txt', 'md'].includes(extension) && ['text/plain', 'text/markdown', 'text/x-markdown', 'application/octet-stream'].includes(file.mimetype);
        const isPdf = extension === 'pdf' && file.mimetype === 'application/pdf';
        if (!isText && !isPdf) return callback(new Error('Upload a PDF, TXT, or Markdown note.'));
        callback(null, true);
    }
});

function publicNote(note) {
    return {
        id: note._id.toString(),
        title: note.title,
        originalName: note.originalName,
        characterCount: note.content.length,
        createdAt: note.createdAt
    };
}

router.get('/', async (req, res) => {
    try {
        const notes = await Note.find({ userId: req.session.userId }).sort({ createdAt: -1 }).limit(100);
        return res.json({ success: true, notes: notes.map(publicNote) });
    } catch (error) {
        console.error('Note list failed:', error?.name || 'UnknownError');
        return res.status(500).json({ success: false, message: 'Unable to load your notes.' });
    }
});

router.post('/upload', upload.single('note'), async (req, res) => {
    if (!req.file) return res.status(400).json({ success: false, message: 'Choose a note file to upload.' });

    try {
        let content;
        if (req.file.mimetype === 'application/pdf') {
            if (req.file.buffer.subarray(0, 5).toString() !== '%PDF-') {
                return res.status(400).json({ success: false, message: 'The selected file is not a valid PDF.' });
            }
            const parser = new PDFParse({ data: req.file.buffer });
            try {
                const result = await parser.getText();
                content = result.text;
            } finally {
                await parser.destroy();
            }
        } else {
            content = req.file.buffer.toString('utf8');
        }

        content = String(content || '').replace(/\u0000/g, '').trim();
        if (content.length < 20) {
            return res.status(400).json({ success: false, message: 'This file has too little readable text. Scanned PDFs need OCR before upload.' });
        }
        if (content.length > MAX_NOTE_CHARS) {
            return res.status(413).json({ success: false, message: 'Extracted notes are too long. Keep each upload under 120,000 characters.' });
        }

        const originalName = req.file.originalname.replace(/[\\/]/g, '').slice(0, 180) || 'Study notes';
        const title = originalName.replace(/\.(pdf|txt|md)$/i, '').trim() || 'Study notes';
        const note = await Note.create({ userId: req.session.userId, title, originalName, content });
        return res.status(201).json({ success: true, message: 'Your notes were uploaded. Select them and enter a study topic; the AI will check relevance and note sufficiency before generating study materials.', note: publicNote(note) });
    } catch (error) {
        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ success: false, message: 'Choose a file smaller than 4 MB.' });
        }
        console.error('Note upload failed:', error?.name || 'UnknownError');
        return res.status(400).json({ success: false, message: 'We could not read that file. Try a text based PDF, TXT, or Markdown file.' });
    }
});

router.delete('/:noteId', async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.noteId)) {
        return res.status(400).json({ success: false, message: 'Invalid note ID.' });
    }
    try {
        const note = await Note.findOneAndDelete({ _id: req.params.noteId, userId: req.session.userId });
        if (!note) return res.status(404).json({ success: false, message: 'Note not found.' });
        return res.json({ success: true, message: 'Note deleted.' });
    } catch (error) {
        console.error('Note deletion failed:', error?.name || 'UnknownError');
        return res.status(500).json({ success: false, message: 'Unable to delete that note.' });
    }
});

router.use((error, _req, res, next) => {
    if (error instanceof multer.MulterError) {
        const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        return res.status(status).json({ success: false, message: status === 413 ? 'Choose a file smaller than 4 MB.' : 'Choose one supported note file.' });
    }
    if (error) return res.status(400).json({ success: false, message: error.message || 'Unable to upload that file.' });
    return next();
});

module.exports = router;
