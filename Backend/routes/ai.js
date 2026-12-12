const express = require('express');
const mongoose = require('mongoose');
const { rateLimit } = require('express-rate-limit');

const Quiz = require('../models/Quiz');
const Note = require('../models/Note');
const FlashcardSet = require('../models/FlashcardSet');
const {
    GeminiServiceError,
    generateQuiz,
    generateFlashcards,
    generateQuizFeedback
} = require('../services/geminiService');
const {
    validateQuizGenerationRequest,
    validateFlashcardGenerationRequest,
    validateAnswerSubmission
} = require('../utils/aiValidation');

const router = express.Router();
const MAX_COMBINED_NOTE_CHARS = 15000;

// Keep separate per-account limits for quiz and flashcard generation.
// Login middleware runs before these limiters, so the account ID is available.
const quizGenerationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    keyGenerator: (req) => `user:${String(req.session.userId)}`, // Count requests per signed-in account.
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
        success: false,
        code: 'QUIZ_GENERATION_LIMITED',
        message: 'You have reached the AI quiz request limit (8 requests per 15 minutes). Please wait before trying again. Each note check or approved research retry counts as a request.'
    }
});

const flashcardGenerationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    keyGenerator: (req) => `user:${String(req.session.userId)}`, // Count requests per signed-in account.
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
        success: false,
        code: 'FLASHCARD_GENERATION_LIMITED',
        message: 'You have reached the AI flashcard request limit (8 requests per 15 minutes). Please wait before trying again. Each note check or approved research retry counts as a request.'
    }
});

const submissionLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    keyGenerator: (req) => `user:${String(req.session.userId)}`, // Keep submission limits per account too.
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
        success: false,
        message: 'You have reached the quiz submission limit (10 per 15 minutes). Please wait before submitting again.'
    }
});

function requireLogin(req, res, next) {
    if (!req.session || !req.session.userId) {
        return res.status(401).json({
            success: false,
            message: 'Please log in before using AI study tools.'
        });
    }

    return next();
}

/**
 * Read a student's Gemini key from the request header.
 * The key is passed directly to the Gemini service and is not written to the
 * session, database, application logs, or response body. A server-level key
 * in GEMINI_API_KEY remains the fallback when no personal key is supplied.
 */
function getRequestGeminiApiKey(req, res) {
    const rawKey = req.get('x-gemini-api-key');
    if (rawKey === undefined) return undefined;

    const apiKey = rawKey.trim();
    if (!apiKey) return undefined;

    if (apiKey.length > 512 || /[\r\n]/.test(apiKey)) {
        res.status(400).json({
            success: false,
            message: 'The Gemini API key format is invalid.'
        });
        return null;
    }

    return apiKey;
}

function sendAiError(res, error) {
    if (error instanceof GeminiServiceError) {
        return res.status(error.statusCode).json({
            success: false,
            code: error.code,
            message: error.message
        });
    }

    console.error('AI route error:', error?.name || 'UnknownError');
    return res.status(500).json({
        success: false,
        message: 'Something went wrong while processing your AI request.'
    });
}


function materialAssessmentMessage({ assessment, topic, contentType, allowResearch }) {
    const reason = assessment?.reason ? ` ${assessment.reason}` : '';

    if (allowResearch) {
        return `Even after you approved additional web research, there was not enough reliable information to create ${contentType} for "${topic}".${reason} Try adding more relevant notes or choosing a more specific topic.`;
    }

    const issue = assessment?.status === 'irrelevant'
        ? `The uploaded file or selected notes do not appear relevant to "${topic}".`
        : `The uploaded file or selected notes do not contain enough information about "${topic}" to create reliable ${contentType}.`;

    return `${issue}${reason} Would you like to use AI-assisted additional research about "${topic}" to generate ${contentType}? This will make one additional Gemini generation request and may use more of your API quota.`;
}

function sendMaterialAssessment(res, { assessment, topic, contentType, allowResearch }) {
    return res.status(200).json({
        success: true,
        requiresResearch: !allowResearch,
        researchAttempted: allowResearch,
        assessment,
        message: materialAssessmentMessage({ assessment, topic, contentType, allowResearch })
    });
}

function toPublicQuiz(quiz) {
    return {
        id: quiz._id.toString(),
        title: quiz.title,
        topic: quiz.topic,
        difficulty: quiz.difficulty,
        questionCount: quiz.questions.length,
        sources: quiz.sources || [],
        questions: quiz.questions.map((question) => ({
            id: question._id.toString(),
            question: question.question,
            options: question.options,
            topic: question.topic
        }))
    };
}

async function buildStudyMaterial(userId, noteIds = [], supplementalMaterial = '') {
    if (!Array.isArray(noteIds) || noteIds.length > 5 || noteIds.some((id) => typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id))) {
        throw new GeminiServiceError('Select valid saved notes and try again.', 400, 'INVALID_NOTE_SELECTION');
    }
    const uniqueIds = [...new Set(noteIds.map(String))];
    const notes = uniqueIds.length
        ? await Note.find({ _id: { $in: uniqueIds }, userId }).select('title content')
        : [];
    if (notes.length !== uniqueIds.length) {
        throw new GeminiServiceError('One or more selected notes are unavailable. Refresh your notes and try again.', 404, 'NOTE_NOT_FOUND');
    }
    const sections = notes.map((note) => `Saved note: ${note.title}\n${note.content}`);
    if (supplementalMaterial) sections.push(`Additional study material\n${supplementalMaterial}`);
    const studyMaterial = sections.join('\n\n').trim();
    if (studyMaterial.length < 20 || studyMaterial.length > MAX_COMBINED_NOTE_CHARS) {
        throw new GeminiServiceError('Combined study notes must contain between 20 and 15,000 characters.', 400, 'INVALID_STUDY_MATERIAL');
    }
    return studyMaterial;
}

function toPublicFlashcardSet(set) {
    return {
        id: set._id.toString(),
        title: set.title,
        topic: set.topic,
        difficulty: set.difficulty,
        cards: set.cards,
        sources: set.sources || [],
        createdAt: set.createdAt
    };
}

function safeFeedbackText(value, fallback) {
    if (typeof value !== 'string') return fallback;
    const cleaned = value.trim();
    return cleaned ? cleaned.slice(0, 1200) : fallback;
}

function safeStringArray(value, fallback, maxItems = 5) {
    if (!Array.isArray(value)) return fallback;

    const cleaned = value
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => item.trim().slice(0, 240))
        .slice(0, maxItems);

    return cleaned.length ? cleaned : fallback;
}

/**
 * POST /api/ai/quizzes/generate
 * Body: { topic, studyMaterial, questionCount, difficulty }
 * The answer key is stored in MongoDB and is not returned to the browser.
 */
router.post('/quizzes/generate', requireLogin, quizGenerationLimiter, async (req, res) => {
    const validation = validateQuizGenerationRequest(req.body);

    if (!validation.valid) {
        return res.status(400).json({
            success: false,
            message: validation.message
        });
    }

    const apiKey = getRequestGeminiApiKey(req, res);
    if (apiKey === null) return;

    try {
        const { topic, noteIds, studyMaterial: supplementalMaterial, questionCount, difficulty } = validation.value;
        const allowResearch = req.body?.allowResearch === true;
        const studyMaterial = await buildStudyMaterial(req.session.userId, noteIds, supplementalMaterial);
        const generated = await generateQuiz({
            topic,
            studyMaterial,
            questionCount,
            difficulty,
            apiKey,
            allowResearch
        });

        if (generated.assessment?.status !== 'ready') {
            return sendMaterialAssessment(res, {
                assessment: generated.assessment,
                topic,
                contentType: 'a quiz',
                allowResearch
            });
        }

        const quiz = await Quiz.create({
            userId: req.session.userId,
            title: generated.title,
            topic,
            difficulty,
            sources: generated.sources,
            questions: generated.questions
        });

        return res.status(201).json({
            success: true,
            message: 'Your AI practice quiz is ready.',
            quiz: toPublicQuiz(quiz)
        });
    } catch (error) {
        return sendAiError(res, error);
    }
});

/** POST /api/ai/flashcards/generate */
router.post('/flashcards/generate', requireLogin, flashcardGenerationLimiter, async (req, res) => {
    const validation = validateFlashcardGenerationRequest(req.body);
    if (!validation.valid) {
        return res.status(400).json({ success: false, message: validation.message });
    }
    const apiKey = getRequestGeminiApiKey(req, res);
    if (apiKey === null) return;

    try {
        const { topic, noteIds, studyMaterial: supplementalMaterial, cardCount, difficulty } = validation.value;
        const allowResearch = req.body?.allowResearch === true;
        const studyMaterial = await buildStudyMaterial(req.session.userId, noteIds, supplementalMaterial);
        const generated = await generateFlashcards({ topic, studyMaterial, cardCount, difficulty, apiKey, allowResearch });

        if (generated.assessment?.status !== 'ready') {
            return sendMaterialAssessment(res, {
                assessment: generated.assessment,
                topic,
                contentType: 'flashcards',
                allowResearch
            });
        }

        const set = await FlashcardSet.create({
            userId: req.session.userId,
            title: generated.title,
            topic,
            difficulty,
            cardCount: generated.cards.length,
            cards: generated.cards,
            sources: generated.sources
        });
        return res.status(201).json({
            success: true,
            message: allowResearch
                ? 'Your AI flashcards with additional web research are ready.'
                : 'Your AI flashcards based on your notes are ready.',
            flashcardSet: toPublicFlashcardSet(set)
        });
    } catch (error) {
        return sendAiError(res, error);
    }
});

router.get('/flashcards', requireLogin, async (req, res) => {
    try {
        const sets = await FlashcardSet.find({ userId: req.session.userId })
            .sort({ createdAt: -1 }).limit(50).select('title topic difficulty cardCount createdAt');
        return res.json({ success: true, flashcardSets: sets.map((set) => ({
                id: set._id.toString(), title: set.title, topic: set.topic,
                difficulty: set.difficulty, cardCount: set.cardCount, createdAt: set.createdAt
            })) });
    } catch (error) {
        return sendAiError(res, error);
    }
});

router.get('/flashcards/:setId', requireLogin, async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.setId)) {
        return res.status(400).json({ success: false, message: 'Invalid flashcard set ID.' });
    }
    try {
        const set = await FlashcardSet.findOne({ _id: req.params.setId, userId: req.session.userId });
        if (!set) return res.status(404).json({ success: false, message: 'Flashcard set not found.' });
        return res.json({ success: true, flashcardSet: toPublicFlashcardSet(set) });
    } catch (error) {
        return sendAiError(res, error);
    }
});

/**
 * POST /api/ai/quizzes/:quizId/submit
 * Body: { answers: [{ questionId, selectedOption }] }
 * Grading is performed on the server so the correct answers are not exposed
 * to the browser until the student submits the quiz.
 */
router.post('/quizzes/:quizId/submit', requireLogin, submissionLimiter, async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.quizId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid quiz ID.'
        });
    }

    const apiKey = getRequestGeminiApiKey(req, res);
    if (apiKey === null) return;

    try {
        const quiz = await Quiz.findOne({
            _id: req.params.quizId,
            userId: req.session.userId
        });

        if (!quiz) {
            return res.status(404).json({
                success: false,
                message: 'Quiz not found.'
            });
        }

        const answers = req.body?.answers;
        const validation = validateAnswerSubmission(answers, quiz.questions);

        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message
            });
        }

        const answerByQuestionId = new Map(
            answers.map((answer) => [String(answer.questionId), answer.selectedOption])
        );

        let correctCount = 0;
        const missedTopics = new Set();

        const questionResults = quiz.questions.map((question) => {
            const questionId = question._id.toString();
            const selectedOption = answerByQuestionId.get(questionId);
            const isCorrect = selectedOption === question.correctAnswer;

            if (isCorrect) {
                correctCount += 1;
            } else {
                missedTopics.add(question.topic);
            }

            return {
                questionId,
                question: question.question,
                options: question.options,
                selectedOption,
                correctOption: question.correctAnswer,
                isCorrect,
                explanation: question.explanation,
                topic: question.topic
            };
        });

        const totalQuestions = quiz.questions.length;
        const score = Math.round((correctCount / totalQuestions) * 100);
        const weakTopics = [...missedTopics];

        let overallFeedback = score === 100
            ? 'Excellent work. You answered every question correctly. Try applying these concepts in a more challenging exercise.'
            : `You answered ${correctCount} of ${totalQuestions} questions correctly. Review the topics listed below and try another practice quiz.`;
        let topicsToImprove = weakTopics;
        let recommendations = weakTopics.length
            ? weakTopics.map((topic) => `Review your notes on ${topic}, then explain the concept in your own words.`)
            : ['Try a more challenging quiz or apply the concepts in a small project.'];

        // A grading result is still returned even if the optional AI feedback call fails.
        try {
            const feedback = await generateQuizFeedback({
                topic: quiz.topic,
                difficulty: quiz.difficulty,
                score,
                correctCount,
                totalQuestions,
                weakTopics,
                questionReview: questionResults.map((result) => ({
                    question: result.question,
                    topic: result.topic,
                    selectedAnswer: result.options[result.selectedOption],
                    correctAnswer: result.options[result.correctOption],
                    isCorrect: result.isCorrect,
                    explanation: result.explanation
                })),
                apiKey
            });

            overallFeedback = safeFeedbackText(feedback?.overallFeedback, overallFeedback);

            // Only allow the AI to name topics the student actually missed.
            const allowedTopics = new Set(weakTopics.map((topic) => topic.toLowerCase()));
            const aiTopics = safeStringArray(feedback?.topicsToImprove, [], 5)
                .filter((topic) => allowedTopics.has(topic.toLowerCase()));
            topicsToImprove = weakTopics.length ? (aiTopics.length ? aiTopics : weakTopics) : [];
            recommendations = safeStringArray(feedback?.recommendations, recommendations, 4);
        } catch (feedbackError) {
            console.warn('AI feedback generation failed; returning calculated quiz results:', feedbackError?.code || feedbackError?.name || 'UnknownError');
        }

        quiz.attempts.push({
            answers: answers.map((answer) => ({
                questionId: answer.questionId,
                selectedOption: answer.selectedOption
            })),
            correctCount,
            score,
            overallFeedback,
            topicsToImprove,
            recommendations
        });

        await quiz.save();

        return res.status(200).json({
            success: true,
            result: {
                quizId: quiz._id.toString(),
                score,
                correctCount,
                totalQuestions,
                overallFeedback,
                topicsToImprove,
                recommendations,
                questionResults
            }
        });
    } catch (error) {
        return sendAiError(res, error);
    }
});

router.get('/quizzes/history', requireLogin, async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.session.userId);
        const [history] = await Quiz.aggregate([
            { $match: { userId } },
            { $unwind: '$attempts' },
            {
                $facet: {
                    attempts: [
                        { $sort: { 'attempts.submittedAt': -1 } },
                        { $limit: 100 },
                        {
                            $project: {
                                _id: 0,
                                topic: '$topic',
                                difficulty: '$difficulty',
                                score: '$attempts.score',
                                correctCount: '$attempts.correctCount',
                                totalQuestions: { $size: '$questions' },
                                submittedAt: '$attempts.submittedAt'
                            }
                        }
                    ],
                    bestScore: [
                        { $group: { _id: null, score: { $max: '$attempts.score' } } },
                        { $project: { _id: 0, score: 1 } }
                    ]
                }
            }
        ]);

        return res.json({
            success: true,
            attempts: history?.attempts || [],
            bestScore: history?.bestScore?.[0]?.score ?? null
        });
    } catch (error) {
        return sendAiError(res, error);
    }
});

router.get('/quizzes/progress', requireLogin, async (req, res) => {
    try {
        const quizzes = await Quiz.find({
            userId: req.session.userId
        }).select('attempts');

        const attempts = quizzes.flatMap(quiz => quiz.attempts);

        attempts.sort((a, b) => b.submittedAt - a.submittedAt);

        const quizCount = attempts.length;

        const averageScore = quizCount > 0
            ? Math.round(attempts.reduce((sum, attempt) =>
                sum + attempt.score, 0) / quizCount)
            : null;

        res.json({
            success: true,
            quizCount,
            averageScore,
            recommendations: attempts[0]?.recommendations || []
        });
    } catch (error) {
        return sendAiError(res, error);
    }
});
module.exports = router;
