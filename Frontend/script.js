// Flashcards are generated from the signed-in user's saved notes.
let currentCard = 0;
let showingAnswer = false;
let reviewedCards = new Set();
let activeFlashcardSet = null;

// Flashcard Elements
const cardContent = document.getElementById("card-content");
const cardType = document.getElementById("card-type");
const cardCounter = document.getElementById("card-counter");
const flipButton = document.getElementById("flip-card");
const previousButton = document.getElementById("previous-card");
const progressBar = document.getElementById("progress-bar");
const nextButton = document.getElementById("next-card");
const flashcardProgress = document.getElementById("flashcard-progress");
const studySet = document.getElementById("study-set");
let flashcardSelectionRequestId = 0;

// =============================
// Shared API configuration and request helper
// =============================
const MIND_VAULT_API_BASE_URL = (
    window.MIND_VAULT_API_BASE_URL || window.location.origin
).replace(/\/$/, "");

const GEMINI_SESSION_KEY = "mindVaultGeminiApiKey";
const LEGACY_GEMINI_SESSION_KEY = "studyTrackGeminiApiKey";

function getSavedGeminiApiKey() {
    let apiKey = sessionStorage.getItem(GEMINI_SESSION_KEY);
    if (!apiKey) {
        apiKey = sessionStorage.getItem(LEGACY_GEMINI_SESSION_KEY);
        if (apiKey) {
            sessionStorage.setItem(GEMINI_SESSION_KEY, apiKey);
            sessionStorage.removeItem(LEGACY_GEMINI_SESSION_KEY);
        }
    }
    return apiKey || "";
}

async function requestStudyTrackApi(endpoint, options = {}) {
    const headers = {
        ...(options.headers || {})
    };

    if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
    }

    // Personal API keys are attached only to this app's AI endpoints.
    if (endpoint.startsWith("/api/ai/")) {
        const personalApiKey = getSavedGeminiApiKey();
        if (personalApiKey) {
            headers["x-gemini-api-key"] = personalApiKey;
        }
    }

    const response = await fetch(`${MIND_VAULT_API_BASE_URL}${endpoint}`, {
        ...options,
        credentials: "include",
        headers
    });

    let payload = {};
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
        try {
            payload = await response.json();
        } catch {
            throw new Error("The server returned invalid JSON.");
        }
    } else {
        const responseText = await response.text();
        payload = { message: responseText };
    }

    if (!response.ok) {
        const error = new Error(payload.message || "The request could not be completed.");
        error.status = response.status;
        error.code = payload.code;
        throw error;
    }

    return payload;
}

function setFormMessage(element, message, isError = false) {
    if (!element) return;
    element.textContent = message;
    element.style.color = isError ? "#b42318" : "#067647";
}

// Show an explicit opt-in before any additional topic research is performed.
function showResearchDecision(form, messageElement, promptText, onAccept) {
    form.parentElement.querySelector('.ai-research-decision')?.remove();

    const panel = document.createElement('section');
    panel.className = 'ai-research-decision';
    panel.setAttribute('aria-label', 'Additional research choice');

    const prompt = document.createElement('p');
    prompt.textContent = promptText;

    const actions = document.createElement('div');
    actions.className = 'ai-research-actions';

    const acceptButton = document.createElement('button');
    acceptButton.type = 'button';
    acceptButton.className = 'btn-primary';
    acceptButton.textContent = 'Yes, use additional research';

    const cancelButton = document.createElement('button');
    cancelButton.type = 'button';
    cancelButton.className = 'btn-outline';
    cancelButton.textContent = 'No, I will update my notes';

    acceptButton.addEventListener('click', async () => {
        acceptButton.disabled = true;
        cancelButton.disabled = true;
        acceptButton.textContent = 'Researching and generating...';
        try {
            await onAccept();
        } catch (error) {
            setFormMessage(messageElement, error.message || 'Unable to use additional research.', true);
        } finally {
            panel.remove();
        }
    });

    cancelButton.addEventListener('click', () => {
        panel.remove();
        setFormMessage(messageElement, 'No additional research was used. Add relevant notes or change the topic, then try again.');
    });

    actions.append(acceptButton, cancelButton);
    panel.append(prompt, actions);
    form.insertAdjacentElement('afterend', panel);
}

// =============================
// User note library shared by quizzes and flashcards
// =============================
const noteUploadForm = document.getElementById("note-upload-form");
const noteFileInput = document.getElementById("note-file");
const noteMessage = document.getElementById("note-message");
const availableNotes = document.getElementById("available-notes");
let savedNotes = [];

function selectedNoteIds() {
    if (!availableNotes) return [];
    return [...availableNotes.querySelectorAll('input[name="selected-note"]:checked')].map((input) => input.value);
}

function validateSelectedMaterialSize(noteIds, supplementalMaterial, messageElement) {
    if (noteIds.length > 5) {
        setFormMessage(messageElement, 'Select no more than five saved notes at a time.', true);
        return false;
    }

    const selectedIds = new Set(noteIds);
    const selectedNotes = savedNotes.filter((note) => selectedIds.has(note.id));
    const materialSections = selectedNotes.map((note) =>
        "Saved note: ".length + note.title.length + 1 + Number(note.characterCount || 0)
    );

    if (supplementalMaterial) {
        materialSections.push("Additional study material\n".length + supplementalMaterial.length);
    }

    const separatorCharacters = Math.max(0, materialSections.length - 1) * 2;
    const totalCharacters = materialSections.reduce((total, length) => total + length, 0) + separatorCharacters;

    if (totalCharacters > 15000) {
        setFormMessage(
            messageElement,
            'The selected notes and additional text exceed the 15,000-character AI limit. Select fewer notes or shorten the text before generating.',
            true
        );
        return false;
    }

    return true;
}

function renderNotes() {
    if (!availableNotes) return;
    availableNotes.replaceChildren();
    if (!savedNotes.length) {
        const empty = document.createElement("p");
        empty.textContent = "No notes uploaded yet. Upload a file to build your private study library.";
        availableNotes.appendChild(empty);
        return;
    }

    savedNotes.forEach((note) => {
        const row = document.createElement("div");
        row.className = "saved-note-row";
        const label = document.createElement("label");
        label.className = "saved-note-label";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.name = "selected-note";
        checkbox.value = note.id;
        checkbox.addEventListener("change", () => {
            if (selectedNoteIds().length > 5) {
                checkbox.checked = false;
                setFormMessage(noteMessage, "You can select up to five saved notes at a time.", true);
            } else {
                setFormMessage(noteMessage, "");
            }
        });
        const title = document.createElement("span");
        title.textContent = `${note.title} · ${note.characterCount.toLocaleString()} characters`;
        label.append(checkbox, title);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "btn-outline note-delete-button";
        remove.textContent = "Delete";
        remove.addEventListener("click", async () => {
            remove.disabled = true;
            try {
                await requestStudyTrackApi(`/api/notes/${encodeURIComponent(note.id)}`, { method: "DELETE" });
                await loadNotes();
                setFormMessage(noteMessage, "Note deleted.");
            } catch (error) {
                setFormMessage(noteMessage, error.message, true);
                remove.disabled = false;
            }
        });
        row.append(label, remove);
        availableNotes.appendChild(row);
    });
}

async function loadNotes() {
    if (!availableNotes) return;
    try {
        const payload = await requestStudyTrackApi("/api/notes");
        savedNotes = payload.notes || [];
        renderNotes();
        if (studySetCount) studySetCount.textContent = String(savedNotes.length);
    } catch (error) {
        if (error.status !== 401) setFormMessage(noteMessage, error.message, true);
    }
}

if (availableNotes) loadNotes();

if (noteUploadForm && noteFileInput) {
    noteUploadForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const file = noteFileInput.files?.[0];
        if (!file) return setFormMessage(noteMessage, "Choose a note file first.", true);
        const button = noteUploadForm.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = "Uploading...";
        const formData = new FormData();
        formData.append("note", file);
        try {
            const payload = await requestStudyTrackApi("/api/notes/upload", { method: "POST", body: formData });
            noteUploadForm.reset();
            await loadNotes();
            setFormMessage(noteMessage, payload.message || "Notes uploaded.");
        } catch (error) {
            setFormMessage(noteMessage, error.message, true);
        } finally {
            button.disabled = false;
            button.textContent = "Upload notes";
        }
    });
}

// =============================
// AI flashcard set generation and review
// =============================
const flashcardForm = document.getElementById("flashcard-form");
const flashcardStudy = document.getElementById("flashcard-study");
const flashcardMessage = document.getElementById("flashcard-message");
const flashcardSourceSection = document.getElementById("flashcard-sources");
const flashcardSourceList = document.getElementById("flashcard-source-list");
const flashcardProgressSection = document.getElementById("flashcard-progress-section");

function updateFlashcardProgress() {
    if (!activeFlashcardSet || !progressBar || !flashcardProgress) return;
    progressBar.max = activeFlashcardSet.cards.length;
    progressBar.value = reviewedCards.size;
    flashcardProgress.textContent = `${reviewedCards.size} out of ${activeFlashcardSet.cards.length} flashcards reviewed`;
}

function displayCard() {
    if (!activeFlashcardSet || !cardContent) return;
    showingAnswer = false;
    cardContent.textContent = activeFlashcardSet.cards[currentCard].question;
    cardType.textContent = "Question";
    flipButton.textContent = "Reveal Answer";
    cardCounter.textContent = `Flashcard ${currentCard + 1} of ${activeFlashcardSet.cards.length}`;
    previousButton.disabled = currentCard === 0;
    nextButton.disabled = currentCard === activeFlashcardSet.cards.length - 1;
}

function showFlashcardSet(set) {
    activeFlashcardSet = set;
    currentCard = 0;
    const stored = sessionStorage.getItem(`mindVaultReviewed:${set.id}`);
    try {
        const storedIndexes = JSON.parse(stored || "[]");
        reviewedCards = new Set(Array.isArray(storedIndexes)
            ? storedIndexes.filter((index) => Number.isInteger(index) && index >= 0 && index < set.cards.length)
            : []);
    } catch {
        reviewedCards = new Set();
    }
    document.getElementById("flashcard-set-title").textContent = `${set.title} · ${set.difficulty}`;
    flashcardStudy.hidden = false;
    flashcardProgressSection.hidden = false;
    displayCard();
    updateFlashcardProgress();

    flashcardSourceList.replaceChildren();
    (set.sources || []).forEach((source) => {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = source.title;
        item.appendChild(link);
        flashcardSourceList.appendChild(item);
    });
    flashcardSourceSection.hidden = !set.sources?.length;
}

async function loadFlashcardSets(selectedId = "") {
    if (!studySet) return;
    try {
        const payload = await requestStudyTrackApi("/api/ai/flashcards");
        studySet.replaceChildren(new Option("Choose a saved set", ""));
        (payload.flashcardSets || []).forEach((set) => studySet.add(new Option(`${set.title} · ${set.cardCount} cards`, set.id)));
        if (activeFlashcardSet && ![...studySet.options].some((option) => option.value === activeFlashcardSet.id)) {
            studySet.add(new Option(`${activeFlashcardSet.title} - ${activeFlashcardSet.cards.length} cards`, activeFlashcardSet.id));
        }
        const preferredId = selectedId || activeFlashcardSet?.id;
        if (preferredId) studySet.value = preferredId;
    } catch (error) {
        if (error.status !== 401) setFormMessage(flashcardMessage, error.message, true);
    }
}

if (studySet) {
    loadFlashcardSets();
    studySet.addEventListener("change", async () => {
        const requestId = ++flashcardSelectionRequestId;
        if (!studySet.value) {
            activeFlashcardSet = null;
            if (flashcardStudy) flashcardStudy.hidden = true;
            if (flashcardProgressSection) flashcardProgressSection.hidden = true;
            if (flashcardSourceSection) flashcardSourceSection.hidden = true;
            return;
        }

        activeFlashcardSet = null;
        if (flashcardStudy) flashcardStudy.hidden = true;
        if (flashcardProgressSection) flashcardProgressSection.hidden = true;
        if (flashcardSourceSection) flashcardSourceSection.hidden = true;
        setFormMessage(flashcardMessage, "Loading saved flashcards...");

        try {
            const payload = await requestStudyTrackApi(`/api/ai/flashcards/${encodeURIComponent(studySet.value)}`);
            if (requestId !== flashcardSelectionRequestId) return;
            showFlashcardSet(payload.flashcardSet);
            setFormMessage(flashcardMessage, "");
        } catch (error) {
            if (requestId === flashcardSelectionRequestId) setFormMessage(flashcardMessage, error.message, true);
        }
    });
}

if (flipButton) {
    flipButton.addEventListener("click", () => {
        if (!activeFlashcardSet) return;
        showingAnswer = !showingAnswer;
        if (showingAnswer) {
            cardContent.textContent = activeFlashcardSet.cards[currentCard].answer;
            cardType.textContent = "Answer";
            flipButton.textContent = "Show Question";
            reviewedCards.add(currentCard);
            sessionStorage.setItem(`mindVaultReviewed:${activeFlashcardSet.id}`, JSON.stringify([...reviewedCards]));
            updateFlashcardProgress();
        } else {
            cardContent.textContent = activeFlashcardSet.cards[currentCard].question;
            cardType.textContent = "Question";
            flipButton.textContent = "Reveal Answer";
        }
    });
}
if (previousButton) previousButton.addEventListener("click", () => { if (currentCard > 0) { currentCard -= 1; displayCard(); } });
if (nextButton) nextButton.addEventListener("click", () => { if (activeFlashcardSet && currentCard < activeFlashcardSet.cards.length - 1) { currentCard += 1; displayCard(); } });

if (flashcardForm) {
    flashcardForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const requestBody = {
            topic: document.getElementById("flashcard-topic").value.trim(),
            studyMaterial: document.getElementById("flashcard-material").value.trim(),
            noteIds: selectedNoteIds(),
            cardCount: Number(document.getElementById("flashcard-count").value),
            difficulty: document.getElementById("flashcard-difficulty").value
        };
        const button = flashcardForm.querySelector('button[type="submit"]');
        if (!requestBody.topic || (!requestBody.studyMaterial && !requestBody.noteIds.length)) {
            setFormMessage(flashcardMessage, "Enter a topic and select saved notes or add study material first.", true);
            return;
        }
        if (!validateSelectedMaterialSize(requestBody.noteIds, requestBody.studyMaterial, flashcardMessage)) {
            return;
        }

        const sendFlashcardRequest = (allowResearch) => requestStudyTrackApi(
            "/api/ai/flashcards/generate",
            { method: "POST", body: JSON.stringify({ ...requestBody, allowResearch }) }
        );

        const displayGeneratedSet = async (payload) => {
            if (!payload.flashcardSet) {
                setFormMessage(flashcardMessage, payload.message || "The available material was not sufficient to create flashcards. Add more relevant notes and try again.", true);
                return false;
            }
            flashcardSelectionRequestId += 1;
            if (studySet) {
                const set = payload.flashcardSet;
                if (![...studySet.options].some((option) => option.value === set.id)) {
                    studySet.add(new Option(`${set.title} - ${set.cards.length} cards`, set.id), 1);
                }
                studySet.value = set.id;
            }
            showFlashcardSet(payload.flashcardSet);
            setFormMessage(flashcardMessage, payload.message || "Your flashcards are ready.");
            return true;
        };

        button.disabled = true;
        button.textContent = "Checking notes...";
        setFormMessage(flashcardMessage, "Checking whether your uploaded notes match the selected topic and contain enough information...");

        try {
            const payload = await sendFlashcardRequest(false);
            if (payload.requiresResearch) {
                setFormMessage(flashcardMessage, payload.message);
                showResearchDecision(flashcardForm, flashcardMessage, payload.message, async () => {
                    button.disabled = true;
                    button.textContent = "Researching topic...";
                    setFormMessage(flashcardMessage, "You approved additional research. MindVault is retrieving a small amount of public topic material, then asking Gemini to create your flashcards.");
                    try {
                        const researchedPayload = await sendFlashcardRequest(true);
                        await displayGeneratedSet(researchedPayload);
                    } catch (error) {
                        setFormMessage(flashcardMessage, error.message, true);
                    } finally {
                        button.disabled = false;
                        button.textContent = "Generate AI Flashcards";
                    }
                });
                return;
            }
            await displayGeneratedSet(payload);
        } catch (error) {
            setFormMessage(flashcardMessage, error.message, true);
        } finally {
            button.disabled = false;
            button.textContent = "Generate AI Flashcards";
        }
    });
}


// =============================
// Signup: create the real MongoDB account
// =============================
const signupForm = document.getElementById("signup-form");
if (signupForm) {
    signupForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const username = document.getElementById("username").value.trim().toLowerCase();
        const email = document.getElementById("email").value.trim().toLowerCase();
        const password = document.getElementById("password").value;
        const confirmPassword = document.getElementById("confirm-password").value;
        const message = document.getElementById("signup-message");
        const submitButton = signupForm.querySelector('button[type="submit"]');
        const passwordBytes = new TextEncoder().encode(password).length;

        if (!/^[a-z0-9_]{3,30}$/.test(username)) {
            setFormMessage(message, "Username must be 3–30 characters and contain only letters, numbers, or underscores.", true);
            return;
        }
        if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) {
            setFormMessage(message, "Enter a valid email address.", true);
            return;
        }
        if (password.length < 8 || passwordBytes > 72) {
            setFormMessage(message, "Password must be at least 8 characters and no more than 72 UTF-8 bytes.", true);
            return;
        }
        if (password !== confirmPassword) {
            setFormMessage(message, "Passwords do not match.", true);
            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "Creating account...";
        setFormMessage(message, "Creating your MindVault account...");

        try {
            await requestStudyTrackApi("/api/auth/signup", {
                method: "POST",
                body: JSON.stringify({ username, email, password })
            });
            window.location.href = "login.html?registered=1";
        } catch (error) {
            setFormMessage(message, error.message, true);
        } finally {
            submitButton.disabled = false;
            submitButton.textContent = "Create Account";
        }
    });
}

// =============================
// Login: establish the backend session
// =============================
const loginForm = document.getElementById("login-form");
if (loginForm) {
    const query = new URLSearchParams(window.location.search);
    if (query.get("registered") === "1") {
        setFormMessage(document.getElementById("login-message"), "Your account was created. Please log in.");
    }

    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const username = document.getElementById("username").value.trim().toLowerCase();
        const password = document.getElementById("password").value;
        const message = document.getElementById("login-message");
        const submitButton = loginForm.querySelector('button[type="submit"]');

        if (!username || !password) {
            setFormMessage(message, "Enter your username and password.", true);
            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "Logging in...";
        setFormMessage(message, "Verifying your account...");

        try {
            const payload = await requestStudyTrackApi("/api/auth/login", {
                method: "POST",
                body: JSON.stringify({ username, password })
            });
            if (payload.requiresVerification) {
                loginForm.hidden = true;
                document.getElementById("password").value = "";
                const verificationForm = document.getElementById("login-verification-form");
                verificationForm.hidden = false;
                setFormMessage(document.getElementById("login-verification-message"), payload.message);
                document.getElementById("login-verification-code").focus();
                return;
            }
            window.location.href = "dashboard.html";
        } catch (error) {
            setFormMessage(message, error.message, true);
        } finally {
            submitButton.disabled = false;
            submitButton.textContent = "Login";
        }
    });
}

// =============================
// Dashboard elements and protected-page session check
// =============================
const studentName = document.getElementById("student-name");
const studySetCount = document.getElementById("study-set-count");
const currentPage = window.location.pathname.split("/").pop().toLowerCase();
const protectedPages = new Set(["dashboard.html", "flashcards.html", "quiz.html", "account-security.html"]);

if (protectedPages.has(currentPage)) {
    requestStudyTrackApi("/api/auth/me")
        .then((payload) => {
            if (studentName && payload.user?.username) {
                studentName.textContent = payload.user.username;
            }
        })
        .catch((error) => {
            if (error.status === 401) {
                window.location.replace("login.html");
                return;
            }

            const quizMessage = document.getElementById("quiz-message");
            if (quizMessage) {
                setFormMessage(quizMessage, "Unable to verify your session. Refresh the page or log in again.", true);
            }
        });
}

// Dashboard summary display
const quizCount = document.getElementById("quizzes-taken-count");
const averageScore = document.getElementById("progress-count");
const aiRecommendation = document.getElementById("ai-recommendation");

if (studySetCount) {
    studySetCount.textContent = "0";
    requestStudyTrackApi("/api/notes").then((payload) => {
        studySetCount.textContent = String(payload.notes?.length || 0);
    }).catch(() => {});
}
async function loadQuizProgress() {
    try {
        const data = await requestStudyTrackApi(
            "/api/ai/quizzes/progress"
        );

        if (quizCount) {
            quizCount.textContent = data.quizCount;
        }

        if (averageScore) {
            averageScore.textContent = data.averageScore !== null
                ? `${data.averageScore}%`
                : "-";
        }
        // Quiz History Statistics
        const historyQuizCount = document.getElementById("history-quiz-count");
        const historyAverageScore = document.getElementById("history-average-score");

        if (historyQuizCount) {
            historyQuizCount.textContent = data.quizCount;
        }

        if (historyAverageScore) {
            historyAverageScore.textContent = data.averageScore !== null
                ? `${data.averageScore}%`
                : "-";
        }
        if (aiRecommendation && data.recommendations.length > 0) {
            aiRecommendation.textContent = data.recommendations.join(" ");
        }
    } catch (error) {
        console.error("Unable to load quiz progress:", error);
    }
}

if (quizCount || averageScore || aiRecommendation) {
    loadQuizProgress();
}

// =============================
// Gemini API key settings
// =============================
const geminiKeyForm = document.getElementById("gemini-key-form");
const geminiKeyInput = document.getElementById("gemini-api-key");
const removeGeminiKeyButton = document.getElementById("remove-gemini-key");
const geminiKeyStatus = document.getElementById("gemini-key-status");
const geminiKeyMessage = document.getElementById("gemini-key-message");

function updateGeminiKeyStatus(message = "") {
    if (!geminiKeyStatus) return;

    const hasPersonalKey = Boolean(getSavedGeminiApiKey());
    geminiKeyStatus.textContent = hasPersonalKey
        ? "Personal key saved for this tab"
        : "No personal key saved";
    geminiKeyStatus.classList.toggle("is-saved", hasPersonalKey);

    if (geminiKeyMessage && message) {
        geminiKeyMessage.textContent = message;
        geminiKeyMessage.style.color = hasPersonalKey ? "#067647" : "#64748b";
    }
}

if (geminiKeyForm && geminiKeyInput) {
    updateGeminiKeyStatus();

    geminiKeyForm.addEventListener("submit", function (event) {
        event.preventDefault();
        const apiKey = geminiKeyInput.value.trim();

        if (!apiKey) {
            setFormMessage(geminiKeyMessage, "Paste your Gemini API key before saving.", true);
            geminiKeyInput.focus();
            return;
        }
        if (apiKey.length > 512 || /[\r\n]/.test(apiKey)) {
            setFormMessage(geminiKeyMessage, "The API key is too long or contains invalid line breaks.", true);
            return;
        }

        sessionStorage.setItem(GEMINI_SESSION_KEY, apiKey);
        sessionStorage.removeItem(LEGACY_GEMINI_SESSION_KEY);
        geminiKeyInput.value = "";
        updateGeminiKeyStatus("Your personal Gemini API key is saved for this tab.");
    });
}

if (removeGeminiKeyButton) {
    removeGeminiKeyButton.addEventListener("click", function () {
        sessionStorage.removeItem(GEMINI_SESSION_KEY);
        sessionStorage.removeItem(LEGACY_GEMINI_SESSION_KEY);
        if (geminiKeyInput) geminiKeyInput.value = "";
        updateGeminiKeyStatus("Your personal API key has been removed from this tab.");
    });
}

// =============================
// Gemini AI quiz page
// =============================
const quizForm = document.getElementById("quiz-form");
const quizSection = document.getElementById("quiz-section");
const quizQuestion = document.getElementById("quiz-questions");
const quizResult = document.getElementById("quiz-results");
const submitQuiz = document.getElementById("submit-quiz");
const retryQuiz = document.getElementById("retake-quiz");
let activeQuiz = null;

function displayQuestions(quiz) {
    quizQuestion.replaceChildren();
    document.getElementById("question-counter").textContent =
        `Total Questions: ${quiz.questions.length}`;

    quiz.questions.forEach((question, questionIndex) => {
        const questionCard = document.createElement("article");
        questionCard.className = "question-card";

        const heading = document.createElement("h3");
        heading.textContent = `${questionIndex + 1}. ${question.question}`;
        questionCard.appendChild(heading);

        question.options.forEach((option, optionIndex) => {
            const label = document.createElement("label");
            label.className = "answer-option";

            const input = document.createElement("input");
            input.type = "radio";
            input.name = `question-${questionIndex}`;
            input.value = String(optionIndex);
            input.setAttribute("aria-label", option);

            label.append(input, document.createTextNode(` ${option}`));
            questionCard.appendChild(label);
        });

        quizQuestion.appendChild(questionCard);
    });
}

function displayQuestionReview(questionResults) {
    const reviewContainer = document.getElementById("quiz-answer-review");
    if (!reviewContainer) return;

    reviewContainer.replaceChildren();

    questionResults.forEach((result, index) => {
        const card = document.createElement("article");
        card.className = "question-card";

        const heading = document.createElement("h3");
        heading.textContent = `${index + 1}. ${result.question}`;

        const outcome = document.createElement("p");
        outcome.textContent = result.isCorrect
            ? "✓ Correct"
            : "✗ Incorrect";

        outcome.style.color = result.isCorrect
            ? "#15803d"
            : "#dc2626";

        outcome.style.fontWeight = "600";

        const userAnswer = document.createElement("p");
        userAnswer.textContent =
            `Your answer: ${result.options[result.selectedOption]}`;

        const correctAnswer = document.createElement("p");
        correctAnswer.textContent =
            `Correct answer: ${result.options[result.correctOption]}`;

        const explanation = document.createElement("p");
        explanation.textContent =
            `Explanation: ${result.explanation}`;

        card.append(
            heading,
            outcome,
            userAnswer,
            correctAnswer,
            explanation
        );

        reviewContainer.appendChild(card);
    });
}

if (quizForm) {
    quizForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const quizMessage = document.getElementById("quiz-message");
        const generateButton = quizForm.querySelector('button[type="submit"]');
        const requestBody = {
            topic: document.getElementById("study-topic").value.trim(),
            studyMaterial: document.getElementById("study-material").value.trim(),
            noteIds: selectedNoteIds(),
            questionCount: Number(document.getElementById("question-count").value),
            difficulty: document.getElementById("difficulty").value
        };

        if (!requestBody.topic || (!requestBody.studyMaterial && !requestBody.noteIds.length)) {
            setFormMessage(quizMessage, "Enter a topic and select saved notes or add study material first.", true);
            return;
        }
        if (!validateSelectedMaterialSize(requestBody.noteIds, requestBody.studyMaterial, quizMessage)) {
            return;
        }

        const sendQuizRequest = (allowResearch) => requestStudyTrackApi("/api/ai/quizzes/generate", {
            method: "POST",
            body: JSON.stringify({ ...requestBody, allowResearch })
        });

        const displayGeneratedQuiz = (payload) => {
            if (!payload.quiz) {
                setFormMessage(quizMessage, payload.message || "The available material was not sufficient to create a quiz. Add more relevant notes and try again.", true);
                return false;
            }
            activeQuiz = payload.quiz;
            displayQuestions(activeQuiz);
            quizSection.hidden = false;
            submitQuiz.disabled = false;
            setFormMessage(quizMessage, payload.message || `Generated ${activeQuiz.questionCount} questions for ${activeQuiz.topic}.`);
            return true;
        };

        generateButton.disabled = true;
        generateButton.textContent = "Checking notes...";
        setFormMessage(quizMessage, "Checking whether your uploaded notes match the selected topic and contain enough information...");
        quizSection.hidden = true;
        quizResult.hidden = true;

        try {
            const payload = await sendQuizRequest(false);
            if (payload.requiresResearch) {
                setFormMessage(quizMessage, payload.message);
                showResearchDecision(quizForm, quizMessage, payload.message, async () => {
                    generateButton.disabled = true;
                    generateButton.textContent = "Researching topic...";
                    setFormMessage(quizMessage, "You approved additional research. MindVault is retrieving a small amount of public topic material, then asking Gemini to create your quiz.");
                    try {
                        const researchedPayload = await sendQuizRequest(true);
                        displayGeneratedQuiz(researchedPayload);
                    } catch (error) {
                        setFormMessage(quizMessage, error.message, true);
                    } finally {
                        generateButton.disabled = false;
                        generateButton.textContent = "Generate AI Quiz";
                    }
                });
                return;
            }
            displayGeneratedQuiz(payload);
        } catch (error) {
            setFormMessage(quizMessage, error.message, true);
        } finally {
            generateButton.disabled = false;
            generateButton.textContent = "Generate AI Quiz";
        }
    });
}


if (submitQuiz) {
    submitQuiz.addEventListener("click", async function () {
        if (!activeQuiz) return;

        const answers = [];
        for (let index = 0; index < activeQuiz.questions.length; index += 1) {
            const selected = document.querySelector(`input[name="question-${index}"]:checked`);
            if (!selected) {
                setFormMessage(
                    document.getElementById("quiz-message"),
                    `Please answer question ${index + 1} before submitting.`,
                    true
                );
                return;
            }

            answers.push({
                questionId: activeQuiz.questions[index].id,
                selectedOption: Number(selected.value)
            });
        }

        submitQuiz.disabled = true;
        submitQuiz.textContent = "Grading...";

        try {
            const payload = await requestStudyTrackApi(
                `/api/ai/quizzes/${encodeURIComponent(activeQuiz.id)}/submit`,
                {
                    method: "POST",
                    body: JSON.stringify({ answers })
                }
            );

            const result = payload.result;
            document.getElementById("quiz-score").textContent = `${result.score}%`;
            document.getElementById("quiz-feedback").textContent =
                `${result.correctCount} out of ${result.totalQuestions} correct. ${result.overallFeedback}`;
            document.getElementById("topics-to-improve").textContent =
                result.topicsToImprove.length ? result.topicsToImprove.join(", ") : "None — great work!";
            document.getElementById("quiz-recommendations").textContent =
                result.recommendations.join(" ");

            const sourceSection = document.getElementById("quiz-sources");
            const sourceList = document.getElementById("quiz-source-list");
            sourceList.replaceChildren();
            (activeQuiz.sources || []).forEach((source) => {
                const item = document.createElement("li");
                const link = document.createElement("a");
                link.href = source.url;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.textContent = source.title;
                item.appendChild(link);
                sourceList.appendChild(item);
            });
            sourceSection.hidden = !activeQuiz.sources?.length;

            displayQuestionReview(result.questionResults);
            quizResult.hidden = false;

        } catch (error) {
            setFormMessage(document.getElementById("quiz-message"), error.message, true);
            submitQuiz.disabled = false;
        } finally {
            submitQuiz.textContent = "Submit Quiz";
        }
    });
}

if (retryQuiz) {
    retryQuiz.addEventListener("click", function () {
        if (!activeQuiz) return;
        quizResult.hidden = true;
        submitQuiz.disabled = false;
        document.getElementById("quiz-message").textContent = "Try the same quiz again, or generate a new one above.";
        displayQuestions(activeQuiz);
    });
}

// =============================
// Logout: destroy the real backend session and clear the personal key
// =============================
const logoutButton = document.getElementById("logout-button");
if (logoutButton) {
    logoutButton.addEventListener("click", async function (event) {
        event.preventDefault();
        logoutButton.setAttribute("aria-disabled", "true");

        try {
            await requestStudyTrackApi("/api/auth/logout", { method: "POST" });
        } catch (error) {
            console.warn("The logout request could not be confirmed.");
        } finally {
            sessionStorage.clear();
            window.location.href = "login.html";
        }
    });
}

// Quiz History
const quizHistoryList = document.getElementById("quiz-history-list");

async function loadQuizHistory() {
    if (!quizHistoryList) return;

    try {
        const data = await requestStudyTrackApi("/api/ai/quizzes/history");
        const attempts = data.attempts;

        quizHistoryList.replaceChildren();

        if (attempts.length === 0) {
            quizHistoryList.textContent = "No completed quizzes yet.";
            return;
        }

        const bestScore = document.getElementById("history-best-score");

        if (bestScore) {
            bestScore.textContent = data.bestScore !== null
                ? `${data.bestScore}%`
                : "-";
        }

        attempts.forEach(attempt => {
            const card = document.createElement("article");
            card.className = "history-card";

            const header = document.createElement("div");
            header.className = "history-header";

            const topic = document.createElement("h3");
            topic.textContent = attempt.topic;

            const score = document.createElement("span");
            score.className = "history-score";
            score.textContent = `${attempt.score}%`;

            header.append(topic, score);

            const details = document.createElement("p");
            details.className = "history-details";
            details.textContent =
                `${attempt.difficulty} · ${new Date(attempt.submittedAt).toLocaleDateString()}`;

            const results = document.createElement("p");
            results.textContent =
                `${attempt.correctCount} out of ${attempt.totalQuestions} questions correct`;

            card.append(header, details, results);
            quizHistoryList.appendChild(card);
        });

    } catch (error) {
        quizHistoryList.textContent =
            "Quiz history is currently unavailable.";
    }
}

if (quizHistoryList) {
    loadQuizHistory();
}

// Forgot Password
const forgotPasswordForm = document.getElementById("forgot-password-form");
const forgotPasswordMessage = document.getElementById("forgot-password-message");

if (forgotPasswordForm) {
    forgotPasswordForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const email = document.getElementById("email").value.trim();
        const button = forgotPasswordForm.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            const result = await requestStudyTrackApi("/api/auth/request-recovery-code", { method: "POST", body: JSON.stringify({ email }) });
            // Keep the email in this tab only; never put codes or email addresses in URLs.
            sessionStorage.setItem("mindvaultRecoveryEmail", email);
            sessionStorage.setItem("mindvaultRecoveryMessage", result.message);
            window.location.href = "recovery.html?method=email";
        } catch (error) {
            setFormMessage(forgotPasswordMessage, error.message, true);
        } finally { button.disabled = false; }
    });
}
// Reset Password
const resetPasswordForm = document.getElementById("reset-password-form");
const resetPasswordMessage = document.getElementById("reset-password-message");

if (resetPasswordForm) {
    resetPasswordForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const password = document.getElementById("new-password").value;
        const confirmPassword = document.getElementById("confirm-password").value;
        const token = new URLSearchParams(window.location.search).get("token");

        if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
            setFormMessage(resetPasswordMessage,
                "Password must be at least 8 characters and no more than 72 UTF-8 bytes.", true);
            return;
        }

        if (password !== confirmPassword) {
            setFormMessage(resetPasswordMessage,
                "Passwords do not match.", true);
            return;
        }

        if (!token) {
            setFormMessage(resetPasswordMessage,
                "Invalid or missing reset link.", true);
            return;
        }

        try {
            await requestStudyTrackApi("/api/auth/reset-password", {
                method: "POST",
                body: JSON.stringify({ token, password })
            });

            setFormMessage(resetPasswordMessage,
                "Password reset successfully!");

            setTimeout(function () {
                window.location.href = "login.html";
            }, 2000);

        } catch (error) {
            setFormMessage(resetPasswordMessage,
                error.message || "Unable to reset password. Request a new reset link.", true);
        }
    });
}


const loginVerificationForm = document.getElementById("login-verification-form");
if (loginVerificationForm) {
    loginVerificationForm.addEventListener("submit", async event => {
        event.preventDefault();
        const button = loginVerificationForm.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            await requestStudyTrackApi("/api/auth/verify-login-code", { method: "POST", body: JSON.stringify({ code: document.getElementById("login-verification-code").value.trim() }) });
            window.location.href = "dashboard.html";
        } catch (error) { setFormMessage(document.getElementById("login-verification-message"), error.message, true); }
        finally { button.disabled = false; }
    });
}

const accountRecoveryForm = document.getElementById("account-recovery-form");
if (accountRecoveryForm) {
    const method = new URLSearchParams(window.location.search).get("method") === "backup" ? "backup" : "email";
    const identity = document.getElementById("recovery-identity");
    const code = document.getElementById("recovery-code");
    const message = document.getElementById("recovery-message");
    if (method === "email") {
        identity.type = "email";
        identity.autocomplete = "email";
        identity.value = sessionStorage.getItem("mindvaultRecoveryEmail") || "";
        document.getElementById("recovery-identity-label").textContent = "Registered email";
        document.getElementById("recovery-code-label").textContent = "Six-digit email code";
        code.inputMode = "numeric";
        code.maxLength = 6;
        const notice = sessionStorage.getItem("mindvaultRecoveryMessage");
        if (notice) setFormMessage(message, notice);
    } else {
        document.getElementById("recovery-identity-label").textContent = "Username";
        document.getElementById("recovery-code-label").textContent = "Saved backup code";
    }
    accountRecoveryForm.addEventListener("submit", async event => {
        event.preventDefault();
        const password = document.getElementById("recovery-password").value;
        if (password !== document.getElementById("recovery-confirm").value || password.length < 8 || new TextEncoder().encode(password).length > 72) {
            return setFormMessage(message, "Passwords must match and contain 8 characters to 72 UTF-8 bytes.", true);
        }
        const body = { [method === "email" ? "email" : "username"]: identity.value.trim(), code: code.value.trim(), password };
        const button = accountRecoveryForm.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            const result = await requestStudyTrackApi(method === "email" ? "/api/auth/recover-with-email-code" : "/api/auth/recover-with-backup", { method: "POST", body: JSON.stringify(body) });
            sessionStorage.removeItem("mindvaultRecoveryEmail");
            sessionStorage.removeItem("mindvaultRecoveryMessage");
            accountRecoveryForm.reset();
            setFormMessage(message, result.message);
            window.setTimeout(() => window.location.href = "login.html", 1500);
        } catch (error) { setFormMessage(message, error.message, true); button.disabled = false; }
    });
}

const backupCodesForm = document.getElementById("backup-codes-form");
if (backupCodesForm) {
    const message = document.getElementById("backup-codes-message");
    const output = document.getElementById("backup-codes-output");
    backupCodesForm.addEventListener("submit", async event => {
        event.preventDefault();
        if (!window.confirm("Generate new backup codes? All previously saved codes will stop working.")) return;
        const button = backupCodesForm.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            const result = await requestStudyTrackApi("/api/auth/backup-codes", { method: "POST", body: JSON.stringify({ password: document.getElementById("backup-current-password").value }) });
            output.textContent = result.codes.join("\n");
            output.hidden = false;
            setFormMessage(message, "Save these codes privately now. They will not be displayed again.");
        } catch (error) { setFormMessage(message, error.message, true); }
        finally { backupCodesForm.reset(); button.disabled = false; }
    });
}
