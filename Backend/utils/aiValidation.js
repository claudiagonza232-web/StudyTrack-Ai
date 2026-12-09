const ALLOWED_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const ALLOWED_QUESTION_COUNTS = new Set([5, 10, 15]);

function validateQuizGenerationRequest(body = {}) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};

    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const studyMaterial = typeof body.studyMaterial === 'string' ? body.studyMaterial.trim() : '';
    const noteIds = Array.isArray(body.noteIds) ? body.noteIds : [];
    const questionCount = Number(body.questionCount);
    const difficulty = typeof body.difficulty === 'string'
        ? body.difficulty.trim().toLowerCase()
        : '';

    if (!topic || topic.length > 120) {
        return { valid: false, message: 'Enter a topic between 1 and 120 characters.' };
    }

    if (studyMaterial.length > 15000 || noteIds.length > 5 || (!studyMaterial && !noteIds.length) || (studyMaterial && studyMaterial.length < 20 && !noteIds.length)) {
        return { valid: false, message: 'Study material must be between 20 and 15,000 characters, or select at least one saved note (up to five).' };
    }

    if (!ALLOWED_QUESTION_COUNTS.has(questionCount)) {
        return { valid: false, message: 'Choose 5, 10, or 15 questions.' };
    }

    if (!ALLOWED_DIFFICULTIES.has(difficulty)) {
        return { valid: false, message: 'Choose easy, medium, or hard difficulty.' };
    }

    const value = { topic, studyMaterial, questionCount, difficulty };
    if (Array.isArray(body.noteIds)) value.noteIds = noteIds;
    return { valid: true, value };
}

function validateFlashcardGenerationRequest(body = {}) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const studyMaterial = typeof body.studyMaterial === 'string' ? body.studyMaterial.trim() : '';
    const noteIds = Array.isArray(body.noteIds) ? body.noteIds : [];
    const cardCount = Number(body.cardCount);
    const difficulty = typeof body.difficulty === 'string' ? body.difficulty.trim().toLowerCase() : '';

    if (!topic || topic.length > 120) return { valid: false, message: 'Enter a topic between 1 and 120 characters.' };
    if (studyMaterial.length > 15000 || noteIds.length > 5 || (!studyMaterial && !noteIds.length) || (studyMaterial && studyMaterial.length < 20 && !noteIds.length)) {
        return { valid: false, message: 'Study material must be between 20 and 15,000 characters, or select at least one saved note (up to five).' };
    }
    if (![5, 10, 15].includes(cardCount)) return { valid: false, message: 'Choose 5, 10, or 15 flashcards.' };
    if (!ALLOWED_DIFFICULTIES.has(difficulty)) return { valid: false, message: 'Choose easy, medium, or hard difficulty.' };
    return { valid: true, value: { topic, studyMaterial, noteIds, cardCount, difficulty } };
}

function validateAnswerSubmission(answers, questions) {
    if (!Array.isArray(answers) || answers.length !== questions.length) {
        return { valid: false, message: 'Submit one answer for every quiz question.' };
    }

    const questionIds = new Set(questions.map((question) => String(question._id)));
    const seenIds = new Set();

    for (const answer of answers) {
        const questionId = String(answer?.questionId || '');
        const selectedOption = answer?.selectedOption;

        if (
            !questionIds.has(questionId) ||
            seenIds.has(questionId) ||
            !Number.isInteger(selectedOption) ||
            selectedOption < 0 ||
            selectedOption > 3
        ) {
            return { valid: false, message: 'One or more submitted answers are invalid. Please try again.' };
        }

        seenIds.add(questionId);
    }

    return { valid: true };
}

module.exports = {
    validateQuizGenerationRequest,
    validateFlashcardGenerationRequest,
    validateAnswerSubmission
};
