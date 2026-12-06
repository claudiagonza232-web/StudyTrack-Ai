const test = require('node:test');
const assert = require('node:assert/strict');
const {
    validateQuizGenerationRequest,
    validateAnswerSubmission
} = require('../utils/aiValidation');

test('accepts valid quiz generation preferences', () => {
    const result = validateQuizGenerationRequest({
        topic: 'Database Systems',
        studyMaterial: 'A primary key uniquely identifies each record in a table.',
        questionCount: '5',
        difficulty: 'medium'
    });

    assert.equal(result.valid, true);
    assert.deepEqual(result.value, {
        topic: 'Database Systems',
        studyMaterial: 'A primary key uniquely identifies each record in a table.',
        questionCount: 5,
        difficulty: 'medium'
    });
});

test('rejects unsupported question counts', () => {
    const result = validateQuizGenerationRequest({
        topic: 'SQL',
        studyMaterial: 'SELECT retrieves data from a database table.',
        questionCount: 7,
        difficulty: 'easy'
    });

    assert.equal(result.valid, false);
    assert.match(result.message, /5, 10, or 15/);
});

test('rejects study material that is too short', () => {
    const result = validateQuizGenerationRequest({
        topic: 'SQL',
        studyMaterial: 'SQL notes',
        questionCount: 5,
        difficulty: 'easy'
    });

    assert.equal(result.valid, false);
    assert.match(result.message, /20 and 15,000/);
});

test('accepts one valid answer for every question', () => {
    const questions = [{ _id: 'q1' }, { _id: 'q2' }];
    const answers = [
        { questionId: 'q1', selectedOption: 0 },
        { questionId: 'q2', selectedOption: 3 }
    ];

    assert.deepEqual(validateAnswerSubmission(answers, questions), { valid: true });
});

test('rejects missing, duplicate, or out-of-range answers', () => {
    const questions = [{ _id: 'q1' }, { _id: 'q2' }];

    assert.equal(validateAnswerSubmission([
        { questionId: 'q1', selectedOption: 0 }
    ], questions).valid, false);

    assert.equal(validateAnswerSubmission([
        { questionId: 'q1', selectedOption: 0 },
        { questionId: 'q1', selectedOption: 1 }
    ], questions).valid, false);

    assert.equal(validateAnswerSubmission([
        { questionId: 'q1', selectedOption: 4 },
        { questionId: 'q2', selectedOption: 1 }
    ], questions).valid, false);
});

const { generateQuiz, GeminiServiceError } = require('../../../../../IdeaProjects/StudyTrack-Ai/Backend/services/geminiService');

test('Gemini service reports a clear error when no API key is configured', async () => {
    const previousKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
        await assert.rejects(
            () => generateQuiz({
                topic: 'SQL',
                studyMaterial: 'SELECT retrieves rows from a relational database table.',
                questionCount: 5,
                difficulty: 'easy'
            }),
            (error) => error instanceof GeminiServiceError && error.code === 'GEMINI_NOT_CONFIGURED'
        );
    } finally {
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
    }
});

test('Gemini service parses structured quiz JSON from the API response', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;

    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';

    const generatedQuiz = {
        title: 'SQL Basics',
        questions: Array.from({ length: 5 }, (_, index) => ({
            question: `Question ${index + 1}?`,
            options: ['Choice A', 'Choice B', 'Choice C', 'Choice D'],
            correctAnswer: 0,
            explanation: 'The notes identify this as the correct choice.',
            topic: 'SQL'
        }))
    };

    let capturedRequest;
    global.fetch = async (url, options) => {
        capturedRequest = { url, options };
        return {
            ok: true,
            json: async () => ({
                candidates: [{
                    content: {
                        parts: [{ text: JSON.stringify(generatedQuiz) }]
                    }
                }]
            })
        };
    };

    try {
        const result = await generateQuiz({
            topic: 'SQL',
            studyMaterial: 'SELECT retrieves rows from a relational database table.',
            questionCount: 5,
            difficulty: 'easy'
        });

        assert.equal(result.title, 'SQL Basics');
        assert.equal(result.questions.length, 5);
        assert.equal(capturedRequest.options.headers['x-goog-api-key'], 'test-only-key');
        assert.match(capturedRequest.url, /test-model:generateContent/);
        const requestBody = JSON.parse(capturedRequest.options.body);
        assert.equal(requestBody.generationConfig.responseMimeType, 'application/json');
        assert.equal(requestBody.generationConfig.responseJsonSchema.type, 'OBJECT');
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
    }
});

test('Gemini service prioritizes a user-provided key over the server fallback key', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;

    process.env.GEMINI_API_KEY = 'server-fallback-key';
    process.env.GEMINI_MODEL = 'test-model';

    const generatedQuiz = {
        title: 'SQL Basics',
        questions: Array.from({ length: 5 }, (_, index) => ({
            question: `Question ${index + 1}?`,
            options: ['Choice A', 'Choice B', 'Choice C', 'Choice D'],
            correctAnswer: 0,
            explanation: 'The notes identify this as the correct choice.',
            topic: 'SQL'
        }))
    };

    let capturedApiKey;
    global.fetch = async (_url, options) => {
        capturedApiKey = options.headers['x-goog-api-key'];
        return {
            ok: true,
            json: async () => ({
                candidates: [{
                    content: { parts: [{ text: JSON.stringify(generatedQuiz) }] }
                }]
            })
        };
    };

    try {
        await generateQuiz({
            topic: 'SQL',
            studyMaterial: 'SELECT retrieves rows from a relational database table.',
            questionCount: 5,
            difficulty: 'easy',
            apiKey: 'personal-user-key'
        });

        assert.equal(capturedApiKey, 'personal-user-key');
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
    }
});

test('handles a non-object quiz request body without throwing', () => {
    const result = validateQuizGenerationRequest(null);
    assert.equal(result.valid, false);
    assert.match(result.message, /topic/i);
});
