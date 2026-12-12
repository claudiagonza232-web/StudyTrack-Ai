const test = require('node:test');
const assert = require('node:assert/strict');
const {
    validateQuizGenerationRequest,
    validateFlashcardGenerationRequest,
    validateAnswerSubmission
} = require('../utils/aiValidation');
const {
    generateQuiz,
    generateFlashcards,
    GeminiServiceError,
    getRetryDelayMs,
    parseRetryDelayMs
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
        assessment: {
            status: 'ready',
            reason: 'The notes cover SQL query fundamentals in sufficient detail.',
            matchedTopics: ['SQL queries', 'Relational databases']
        },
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

function makeGeneratedFlashcards(cardCount = 5) {
    return {
        assessment: {
            status: 'ready',
            reason: 'The notes cover SQL query fundamentals in sufficient detail.',
            matchedTopics: ['SQL queries', 'Relational databases']
        },
        title: 'SQL Basics Flashcards',
        cards: Array.from({ length: cardCount }, (_, index) => ({
            question: `Flashcard question ${index + 1}?`,
            answer: `Flashcard answer ${index + 1}.`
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

function makeWikipediaResearchResponse() {
    return {
        query: {
            pages: [{
                pageid: 123,
                index: 1,
                title: 'SQL',
                extract: 'SQL is a language for managing data in relational databases.',
                fullurl: 'https://en.wikipedia.org/wiki/SQL'
            }]
        }
    };
}

async function withMockedGemini(generatedResponse, callback) {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;
    const previousSearchEnabled = process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
    const requests = [];

    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';
    process.env.GEMINI_GOOGLE_SEARCH_ENABLED = 'true';
    global.fetch = async (url, options) => {
        requests.push({ url, options });
        if (getRequestUrl(url).startsWith('https://en.wikipedia.org/w/api.php?')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeWikipediaResearchResponse(); }
            };
        }
        if (getRequestUrl(url).endsWith('/interactions')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeGroundedResearchResponse(); }
            };
        }
        return makeGeminiResponse(generatedResponse);
    };

    try {
        return await callback(requests);
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
        if (previousSearchEnabled === undefined) delete process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
        else process.env.GEMINI_GOOGLE_SEARCH_ENABLED = previousSearchEnabled;
    }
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

test('accepts valid flashcard generation preferences using selected notes', () => {
    const result = validateFlashcardGenerationRequest({
        topic: 'Database Systems',
        noteIds: ['note-1'],
        cardCount: '10',
        difficulty: 'MEDIUM'
    });

    assert.equal(result.valid, true);
    assert.deepEqual(result.value, {
        topic: 'Database Systems',
        studyMaterial: '',
        noteIds: ['note-1'],
        cardCount: 10,
        difficulty: 'medium'
    });
});

test('rejects invalid flashcard generation preferences', () => {
    assert.equal(validateFlashcardGenerationRequest(null).valid, false);
    assert.equal(validateFlashcardGenerationRequest([]).valid, false);

    const unsupportedCount = validateFlashcardGenerationRequest({
        topic: 'SQL',
        studyMaterial: 'A database query retrieves rows from a relational table.',
        cardCount: 7,
        difficulty: 'easy'
    });
    assert.equal(unsupportedCount.valid, false);
    assert.match(unsupportedCount.message, /5, 10, or 15/);

    assert.equal(validateFlashcardGenerationRequest({
        topic: 'SQL',
        studyMaterial: 'Short notes',
        cardCount: 5,
        difficulty: 'easy'
    }).valid, false);

    assert.equal(validateFlashcardGenerationRequest({
        topic: 'SQL',
        noteIds: ['1', '2', '3', '4', '5', '6'],
        cardCount: 5,
        difficulty: 'easy'
    }).valid, false);

    assert.equal(validateFlashcardGenerationRequest({
        topic: 'SQL',
        studyMaterial: 'A database query retrieves rows from a relational table.',
        cardCount: 5,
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

test('Gemini quiz generation sends one direct GenerateContent request using only student notes', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;
    const previousSearchEnabled = process.env.GEMINI_GOOGLE_SEARCH_ENABLED;

    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';
    process.env.GEMINI_GOOGLE_SEARCH_ENABLED = 'true';
    const studyMaterial = 'A database query retrieves rows from a relational database table.';
    const expectedQuiz = makeGeneratedQuiz(5);
    const requests = [];
    let capturedRequest;

    global.fetch = async (url, options) => {
        requests.push({ url, options });
        if (getRequestUrl(url).startsWith('https://en.wikipedia.org/w/api.php?')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeWikipediaResearchResponse(); }
            };
        }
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
            studyMaterial,
            questionCount: 5,
            difficulty: 'easy'
        });

        assert.equal(result.title, 'SQL Basics');
        assert.equal(result.assessment.status, 'ready');
        assert.equal(result.questions.length, 5);
        assert.equal(requests.length, 1);
        assert.equal(requests[0].options.headers['x-goog-api-key'], 'test-only-key');
        assert.equal(capturedRequest.options.headers['x-goog-api-key'], 'test-only-key');
        assert.deepEqual(result.sources, []);
        assert.match(getRequestUrl(capturedRequest.url), /test-model:generateContent/);

        const requestBody = parseJsonRequestBody(capturedRequest.options.body);
        assert.equal(requestBody.generationConfig.responseMimeType, 'application/json');
        assert.equal(requestBody.generationConfig.responseJsonSchema.type, 'object');
        assert.equal(requestBody.generationConfig.responseJsonSchema.properties.assessment.type, 'object');
        assert.deepEqual(requestBody.generationConfig.responseJsonSchema.properties.assessment.properties.status.enum, ['ready', 'irrelevant', 'insufficient']);
        assert.equal(requestBody.generationConfig.responseJsonSchema.properties.questions.type, 'array');
        assert.equal(requestBody.generationConfig.responseJsonSchema.additionalProperties, false);
        assert.equal(requestBody.generationConfig.responseJsonSchema.properties.questions.items.type, 'object');
        assert.equal(requestBody.generationConfig.responseJsonSchema.properties.questions.items.properties.options.type, 'array');
        assert.equal(requestBody.generationConfig.responseJsonSchema.properties.questions.items.properties.correctAnswer.type, 'integer');
        assert.equal(Object.hasOwn(requestBody.generationConfig, 'temperature'), false);
        assert.equal(requestBody.contents[0].role, 'user');
        const quizPrompt = requestBody.contents[0].parts[0].text;
        assert.ok(quizPrompt.includes(studyMaterial));
        assert.doesNotMatch(quizPrompt, /WEB RESEARCH|Current study research summary/);
        assert.match(quizPrompt, /assess.*relevant|relevant.*notes/i);
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
        if (previousSearchEnabled === undefined) delete process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
        else process.env.GEMINI_GOOGLE_SEARCH_ENABLED = previousSearchEnabled;
    }
});

test('Gemini returns an insufficient assessment without generating a quiz when notes do not support the topic', async () => {
    const originalFetch = global.fetch;
    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';
    let calls = 0;
    const insufficientResponse = {
        assessment: {
            status: 'irrelevant',
            reason: 'The supplied notes discuss Renaissance painting, not database normalization.',
            matchedTopics: ['Renaissance painting']
        },
        title: '',
        questions: []
    };
    global.fetch = async () => {
        calls += 1;
        return makeGeminiResponse(insufficientResponse);
    };

    try {
        const result = await generateQuiz({
            topic: 'Database normalization',
            studyMaterial: 'The Renaissance was a period of European cultural and artistic change.',
            questionCount: 5,
            difficulty: 'medium'
        });
        assert.equal(calls, 1);
        assert.equal(result.assessment.status, 'irrelevant');
        assert.match(result.assessment.reason, /Renaissance painting/);
        assert.deepEqual(result.questions, []);
        assert.deepEqual(result.sources, []);
    } finally {
        global.fetch = originalFetch;
        delete process.env.GEMINI_API_KEY;
        delete process.env.GEMINI_MODEL;
    }
});

test('free-key generation uses public web research without calling paid Google Search grounding', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;
    const previousSearchEnabled = process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
    process.env.GEMINI_API_KEY = 'free-tier-test-key';
    process.env.GEMINI_MODEL = 'test-model';
    delete process.env.GEMINI_GOOGLE_SEARCH_ENABLED;

    const requests = [];
    global.fetch = async (url, options) => {
        requests.push({ url: getRequestUrl(url), options });
        if (getRequestUrl(url).startsWith('https://en.wikipedia.org/w/api.php?')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeWikipediaResearchResponse(); }
            };
        }
        return makeGeminiResponse(makeGeneratedFlashcards(5));
    };

    try {
        const result = await generateFlashcards({
            topic: 'SQL',
            studyMaterial: 'A database query retrieves rows from a relational database table.',
            cardCount: 5,
            difficulty: 'easy',
            allowResearch: true
        });

        assert.equal(requests.length, 2);
        assert.match(requests[0].url, /^https:\/\/en\.wikipedia\.org\/w\/api\.php\?/);
        assert.doesNotMatch(requests[0].url, /database query retrieves/);
        assert.equal(requests[0].options.headers['x-goog-api-key'], undefined);
        assert.match(requests[1].url, /test-model:generateContent/);
        assert.equal(result.sources[0].title, 'Wikipedia: SQL');
        const generationBody = parseJsonRequestBody(requests[1].options.body);
        const generationPrompt = generationBody.contents[0].parts[0].text;
        assert.match(generationPrompt, /A database query retrieves rows/);
        assert.match(generationPrompt, /SQL is a language for managing data/);
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
        if (previousSearchEnabled === undefined) delete process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
        else process.env.GEMINI_GOOGLE_SEARCH_ENABLED = previousSearchEnabled;
    }
});

test('additional research is opt-in and uses public Wikipedia without a second Gemini research request', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = 'personal-test-key';
    process.env.GEMINI_MODEL = 'test-model';
    process.env.GEMINI_GOOGLE_SEARCH_ENABLED = 'true';

    const requestedUrls = [];
    global.fetch = async (url) => {
        const requestUrl = getRequestUrl(url);
        requestedUrls.push(requestUrl);
        if (requestUrl.startsWith('https://en.wikipedia.org/w/api.php?')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeWikipediaResearchResponse(); }
            };
        }
        return makeGeminiResponse(makeGeneratedFlashcards(5));
    };

    try {
        const result = await generateFlashcards({
            topic: 'SQL',
            studyMaterial: 'A database query retrieves rows from a relational database table.',
            cardCount: 5,
            difficulty: 'easy',
            allowResearch: true
        });

        assert.equal(requestedUrls.length, 2);
        assert.ok(requestedUrls[0].startsWith('https://en.wikipedia.org/w/api.php?'));
        assert.doesNotMatch(requestedUrls.join(' '), /\/interactions/);
        assert.match(requestedUrls[1], /test-model:generateContent/);
        assert.equal(result.sources[0].title, 'Wikipedia: SQL');
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
    }
});

test('does not repeatedly retry an exhausted content-generation quota without retry guidance', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;
    const previousSearchEnabled = process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';
    process.env.GEMINI_GOOGLE_SEARCH_ENABLED = 'true';
    let generationCalls = 0;

    global.fetch = async (url) => {
        if (getRequestUrl(url).endsWith('/interactions')) {
            return {
                ok: true,
                status: 200,
                async json() { return makeGroundedResearchResponse(); }
            };
        }
        generationCalls += 1;
        return makeGeminiResponse(null, 429, {});
    };

    try {
        await assert.rejects(
            () => generateQuiz({
                topic: 'SQL',
                studyMaterial: 'A database query retrieves rows from a relational database table.',
                questionCount: 5,
                difficulty: 'easy'
            }),
            (error) => error instanceof GeminiServiceError &&
                error.code === 'GEMINI_GENERATION_RATE_LIMITED' &&
                error.message.includes('could not generate the study content') &&
                error.message.includes('Provider error details are private.')
        );
        assert.equal(generationCalls, 1);
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
        if (previousSearchEnabled === undefined) delete process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
        else process.env.GEMINI_GOOGLE_SEARCH_ENABLED = previousSearchEnabled;
    }
});

test('Gemini service creates flashcards from relevant notes without making an extra research request by default', async () => {
    const studyMaterial = 'A database query retrieves rows from a relational database table.';
    const expectedFlashcards = makeGeneratedFlashcards(5);

    await withMockedGemini(expectedFlashcards, async (requests) => {
        const result = await generateFlashcards({
            topic: 'SQL',
            studyMaterial,
            cardCount: 5,
            difficulty: 'medium'
        });

        assert.equal(requests.length, 1);
        const generationBody = parseJsonRequestBody(requests[0].options.body);
        const flashcardPrompt = generationBody.contents[0].parts[0].text;
        assert.ok(flashcardPrompt.includes('Requested flashcards: exactly 5'));
        assert.ok(flashcardPrompt.includes('Requested difficulty: medium'));
        assert.ok(flashcardPrompt.includes(studyMaterial));
        assert.doesNotMatch(flashcardPrompt, /WEB RESEARCH|Current study research summary/);
        assert.equal(generationBody.generationConfig.responseJsonSchema.properties.assessment.type, 'object');
        assert.equal(generationBody.generationConfig.responseJsonSchema.properties.cards.type, 'array');
        assert.equal(generationBody.generationConfig.responseJsonSchema.properties.cards.items.properties.question.type, 'string');
        assert.equal(generationBody.generationConfig.responseJsonSchema.properties.cards.items.properties.answer.type, 'string');

        assert.equal(result.assessment.status, 'ready');
        assert.equal(result.title, expectedFlashcards.title);
        assert.deepEqual(result.cards, expectedFlashcards.cards);
        assert.equal(result.cards.length, 5);
        assert.deepEqual(result.sources, []);
    });
});

test('Gemini returns an insufficient assessment without creating flashcards when notes lack enough detail', async () => {
    const insufficientResponse = {
        assessment: {
            status: 'insufficient',
            reason: 'The notes name SQL but do not explain enough concepts for five distinct cards.',
            matchedTopics: ['SQL']
        },
        title: '',
        cards: []
    };

    await withMockedGemini(insufficientResponse, async (requests) => {
        const result = await generateFlashcards({
            topic: 'SQL joins',
            studyMaterial: 'SQL is used to query relational databases and the notes mention joins briefly.',
            cardCount: 5,
            difficulty: 'medium'
        });

        assert.equal(requests.length, 1);
        assert.equal(result.assessment.status, 'insufficient');
        assert.match(result.assessment.reason, /not explain enough concepts/);
        assert.deepEqual(result.cards, []);
        assert.deepEqual(result.sources, []);
    });
});

test('Gemini service rejects flashcards with the wrong count or invalid card content', async () => {
    await withMockedGemini(makeGeneratedFlashcards(4), async () => {
        await assert.rejects(
            () => generateFlashcards({
                topic: 'SQL',
                studyMaterial: 'A database query retrieves rows from a relational database table.',
                cardCount: 5,
                difficulty: 'easy'
            }),
            (error) => error instanceof GeminiServiceError && error.code === 'GEMINI_INVALID_FLASHCARDS'
        );
    });

    const invalidFlashcards = makeGeneratedFlashcards(5);
    invalidFlashcards.cards[0].answer = ' ';
    await withMockedGemini(invalidFlashcards, async () => {
        await assert.rejects(
            () => generateFlashcards({
                topic: 'SQL',
                studyMaterial: 'A database query retrieves rows from a relational database table.',
                cardCount: 5,
                difficulty: 'easy'
            }),
            (error) => error instanceof GeminiServiceError && error.code === 'GEMINI_INVALID_FLASHCARD'
        );
    });
});

test('Gemini service prioritizes a user-provided key over the server fallback key', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;
    const previousSearchEnabled = process.env.GEMINI_GOOGLE_SEARCH_ENABLED;

    process.env.GEMINI_API_KEY = 'server-fallback-key';
    process.env.GEMINI_MODEL = 'test-model';
    process.env.GEMINI_GOOGLE_SEARCH_ENABLED = 'true';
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

        assert.deepEqual(capturedApiKeys, ['personal-user-key']);
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
        if (previousSearchEnabled === undefined) delete process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
        else process.env.GEMINI_GOOGLE_SEARCH_ENABLED = previousSearchEnabled;
    }
});

test('Gemini service retries a temporary 503 response once', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;
    const previousSearchEnabled = process.env.GEMINI_GOOGLE_SEARCH_ENABLED;

    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';
    process.env.GEMINI_GOOGLE_SEARCH_ENABLED = 'true';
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

        assert.equal(calls, 2);
        assert.equal(generationCalls, 2);
        assert.equal(result.questions.length, 5);
    } finally {
        global.fetch = originalFetch;
        if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = previousModel;
        if (previousSearchEnabled === undefined) delete process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
        else process.env.GEMINI_GOOGLE_SEARCH_ENABLED = previousSearchEnabled;
    }
});

test('retry delay honors a numeric Retry-After value within the cap', () => {
    assert.equal(getRetryDelayMs('0', 1), 0);
    assert.equal(getRetryDelayMs('2', 1), 2000);
    assert.equal(getRetryDelayMs('10', 1), 10000);
    assert.equal(getRetryDelayMs('60', 1), 30000);
    assert.equal(getRetryDelayMs(null, 2), 2000);
    assert.equal(getRetryDelayMs(null, 1, 1500), 1500);
    assert.equal(parseRetryDelayMs('49m30.5s'), 2970500);
    assert.equal(parseRetryDelayMs('invalid'), null);
});

test('handles malformed generated question data instead of returning it', async () => {
    const originalFetch = global.fetch;
    const previousKey = process.env.GEMINI_API_KEY;
    const previousModel = process.env.GEMINI_MODEL;
    const previousSearchEnabled = process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
    process.env.GEMINI_API_KEY = 'test-only-key';
    process.env.GEMINI_MODEL = 'test-model';
    process.env.GEMINI_GOOGLE_SEARCH_ENABLED = 'true';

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
        if (previousSearchEnabled === undefined) delete process.env.GEMINI_GOOGLE_SEARCH_ENABLED;
        else process.env.GEMINI_GOOGLE_SEARCH_ENABLED = previousSearchEnabled;
    }
});
