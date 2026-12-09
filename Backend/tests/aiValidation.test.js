const test = require('node:test');
const assert = require('node:assert/strict');
const {
    validateQuizGenerationRequest,
    validateAnswerSubmission
} = require('../utils/aiValidation');
const {
    generateQuiz,
    GeminiServiceError,
    getRetryDelayMs
} = require('../services/geminiService');

function getRequestUrl(input) {
    if (typeof input === 'string') return input;
    if (input instanceof URL) return input.href;
    return input.url;
}

/** @param {unknown} body */
function parseJsonRequestBody(body) {
    if (typeof body !== 'string') {
        throw new TypeError('Expected the Gemini request body to be a JSON string.');
    }
    return JSON.parse(body);
}

function makeGeneratedQuiz(questionCount = 5) {
    return {
        title: 'SQL Basics',
        questions: Array.from({ length: questionCount }, (_, index) => ({
            question: `Question ${index + 1}?`,
            options: ['Choice A', 'Choice B', 'Choice C', 'Choice D'],
            correctAnswer: 0,
            explanation: 'The notes identify this as the correct choice.',
            topic: 'SQL'
        }))
    };
}

function makeGeminiResponse(jsonObject, status = 200, headers = {}) {
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: {
            get(name) {
                return headers[name.toLowerCase()] || null;
            }
        },
        body: {
            async cancel() {}
        },
        async json() {
            if (status >= 400) return { error: { message: 'Provider error details are private.' } };
            return {
                candidates: [{
                    finishReason: 'STOP',
                    content: { parts: [{ text: JSON.stringify(jsonObject) }] }
                }]
            };
        }
    };
}

function makeGroundedResearchResponse() {
    return {
        output_text: 'Current study research summary from the web.',
        steps: [{
            type: 'model_output',
            content: [{
                type: 'text',
                text: 'Current study research summary from the web.',
                annotations: [{
                    type: 'url_citation',
                    title: 'Official SQL Reference',
                    url: 'https://example.com/sql-reference'
                }]
            }]
        }]
    };
}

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
        studyMaterial: 'A database query retrieves data from a table.',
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

test('rejects malformed or missing quiz input', () => {
    assert.equal(validateQuizGenerationRequest(null).valid, false);
    assert.equal(validateQuizGenerationRequest([]).valid, false);
    assert.equal(validateQuizGenerationRequest({
        topic: 'SQL',
        studyMaterial: 'A database query retrieves rows from a table.',
        questionCount: 5,
        difficulty: 'expert'
    }).valid, false);
});

test('accepts one valid answer for every question', () => {
    const questions = [{ _id: 'q1' }, { _id: 'q2' }];
    const answers = [
        { questionId: 'q1', selectedOption: 0 },
        { questionId: 'q2', selectedOption: 3 }
    ];

    assert.deepEqual(validateAnswerSubmission(answers, questions), { valid: true });
});

test('rejects missing, duplicate, unknown, and out-of-range answers', () => {
    const questions = [{ _id: 'q1' }, { _id: 'q2' }];

    assert.equal(validateAnswerSubmission([
        { questionId: 'q1', selectedOption: 0 }
    ], questions).valid, false);

    assert.equal(validateAnswerSubmission([
        { questionId: 'q1', selectedOption: 0 },
        { questionId: 'q1', selectedOption: 1 }
    ], questions).valid, false);

    assert.equal(validateAnswerSubmission([
        { questionId: 'q1', selectedOption: 0 },
        { questionId: 'unknown', selectedOption: 1 }
    ], questions).valid, false);

    assert.equal(validateAnswerSubmission([
        { questionId: 'q1', selectedOption: 4 },
        { questionId: 'q2', selectedOption: 1 }
    ], questions).valid, false);
});

test('Gemini service reports a clear error when no API key is configured', async () => {
    const previousKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
        await assert.rejects(
            () => generateQuiz({
                topic: 'SQL',
                studyMaterial: 'A database query retrieves rows from a relational database table.',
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

test('Gemini service sends the documented REST structured JSON configuration', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;

    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';
    const expectedQuiz = makeGeneratedQuiz(5);
    const requests = [];
    let capturedRequest;

    global.fetch = async (url, options) => {
        requests.push({ url, options });
        if (getRequestUrl(url).endsWith('/interactions')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeGroundedResearchResponse(); }
            };
        }
        capturedRequest = { url, options };
        return makeGeminiResponse(expectedQuiz);
    };

    try {
        const result = await generateQuiz({
            topic: 'SQL',
            studyMaterial: 'A database query retrieves rows from a relational database table.',
            questionCount: 5,
            difficulty: 'easy'
        });

        assert.equal(result.title, 'SQL Basics');
        assert.equal(result.questions.length, 5);
        assert.equal(requests.length, 2);
        assert.equal(requests[0].options.headers['x-goog-api-key'], 'test-only-key');
        const researchBody = parseJsonRequestBody(requests[0].options.body);
        assert.equal(researchBody.store, false);
        assert.deepEqual(researchBody.tools, [{ type: 'google_search' }]);
        assert.equal(result.sources[0].url, 'https://example.com/sql-reference');
        assert.equal(capturedRequest.options.headers['x-goog-api-key'], 'test-only-key');
        assert.match(getRequestUrl(capturedRequest.url), /test-model:generateContent/);

        const requestBody = parseJsonRequestBody(capturedRequest.options.body);
        assert.equal(requestBody.generationConfig.responseMimeType, 'application/json');
        assert.equal(requestBody.generationConfig.responseJsonSchema.type, 'object');
        assert.equal(requestBody.generationConfig.responseJsonSchema.properties.questions.type, 'array');
        assert.equal(requestBody.generationConfig.responseJsonSchema.additionalProperties, false);
        assert.equal(requestBody.generationConfig.responseJsonSchema.properties.questions.items.type, 'object');
        assert.equal(requestBody.generationConfig.responseJsonSchema.properties.questions.items.properties.options.type, 'array');
        assert.equal(requestBody.generationConfig.responseJsonSchema.properties.questions.items.properties.correctAnswer.type, 'integer');
        assert.equal(Object.hasOwn(requestBody.generationConfig, 'temperature'), false);
        assert.equal(requestBody.contents[0].role, 'user');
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
    const capturedApiKeys = [];

    global.fetch = async (url, options) => {
        capturedApiKeys.push(options.headers['x-goog-api-key']);
        if (getRequestUrl(url).endsWith('/interactions')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeGroundedResearchResponse(); }
            };
        }
        return makeGeminiResponse(makeGeneratedQuiz(5));
    };

    try {
        await generateQuiz({
            topic: 'SQL',
            studyMaterial: 'A database query retrieves rows from a relational database table.',
            questionCount: 5,
            difficulty: 'easy',
            apiKey: 'personal-user-key'
        });

        assert.deepEqual(capturedApiKeys, ['personal-user-key', 'personal-user-key']);
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
    }
});

test('Gemini service retries a temporary 503 response once', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;

    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';
    let calls = 0;
    let generationCalls = 0;

    global.fetch = async (url) => {
        calls += 1;
        if (getRequestUrl(url).endsWith('/interactions')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeGroundedResearchResponse(); }
            };
        }
        generationCalls += 1;
        if (generationCalls === 1) return makeGeminiResponse(null, 503, { 'retry-after': '0' });
        return makeGeminiResponse(makeGeneratedQuiz(5));
    };

    try {
        const result = await generateQuiz({
            topic: 'SQL',
            studyMaterial: 'A database query retrieves rows from a relational database table.',
            questionCount: 5,
            difficulty: 'easy'
        });

        assert.equal(calls, 3);
        assert.equal(generationCalls, 2);
        assert.equal(result.questions.length, 5);
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
    }
});

test('retry delay honors a numeric Retry-After value within the cap', () => {
    assert.equal(getRetryDelayMs('0', 1), 0);
    assert.equal(getRetryDelayMs('2', 1), 2000);
    assert.equal(getRetryDelayMs('10', 1), 5000);
});

test('handles malformed generated question data instead of returning it', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';

    const invalidQuiz = makeGeneratedQuiz(5);
    invalidQuiz.questions[0].options = ['Same', 'Same', 'C', 'D'];
    global.fetch = async (url) => {
        if (getRequestUrl(url).endsWith('/interactions')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeGroundedResearchResponse(); }
            };
        }
        return makeGeminiResponse(invalidQuiz);
    };

    try {
        await assert.rejects(
            () => generateQuiz({
                topic: 'SQL',
                studyMaterial: 'A database query retrieves rows from a relational database table.',
                questionCount: 5,
                difficulty: 'easy'
            }),
            (error) => error instanceof GeminiServiceError && error.code === 'GEMINI_INVALID_QUESTION'
        );
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
    }
});
