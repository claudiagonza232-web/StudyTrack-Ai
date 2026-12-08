//Flashcard Study Material 

let flashcards = [
    {
        question: "What does SQL stand for?",
        answer: "Structured Query Language"
    },
    {
        question: "What is a Primary Key in databases?",
        answer: "A unique identifier for a record in a table"
    },
    {
        question: "What is a foreign key?",
        answer: "A key that references a key in another or the same table."
    },
    {
        question: "What is an index in a database?",
        answer: "A data structure that improves the speed of data retrieval operations on a table."
    },
    {
        question:"What does SELECT do?",
        answer: "Retrieves data from a database table."
    },
    {
        question: "What does INSERT do?",
        answer: "Adds new data to a database table."
    }
];

const studySets = {
    database: flashcards
};

// Flashcard Variables
let currentCard = 0;
let showingAnswer = false;
let reviewedCards = new Set();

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

//Flashcard Functionality
if(cardContent){
    function displayCard(){
        showingAnswer = false;
        cardContent.textContent = flashcards[currentCard].question;
        cardType.textContent = "Question";
        flipButton.textContent = "Reveal Answer";

        cardCounter.textContent =
            `Flashcard ${currentCard + 1} of ${flashcards.length}`;
        previousButton.disabled = currentCard === 0;
        nextButton.disabled = currentCard === flashcards.length - 1;

    }
// Reveal Answer
    flipButton.addEventListener("click", function () {
        showingAnswer = !showingAnswer;
        if(showingAnswer){
            cardContent.textContent = flashcards[currentCard].answer;
            cardType.textContent = "Answer";
            flipButton.textContent = "Show Question";

            reviewedCards.add(currentCard);
            updateProgress();
        } else {
            cardContent.textContent = flashcards[currentCard].question;
            cardType.textContent = "Question";
            flipButton.textContent = "Reveal Answer";
        }
    });

    //Previous Flashcard
    previousButton.addEventListener("click", function () {
        if(currentCard > 0){
            currentCard--;
            displayCard();
        }
    });

    //Next Flashcard
    nextButton.addEventListener("click", function () {
        if(currentCard < flashcards.length - 1){
            currentCard++;
            displayCard();
        }
    });

    // Update Progress
    function updateProgress(){
        progressBar.max = flashcards.length;
        progressBar.value = reviewedCards.size;

        flashcardProgress.textContent =
            `${reviewedCards.size} out of ${flashcards.length} flashcards reviewed`;
    }
    // Select Study Set
    // Select Study Set
if (studySet) {
    studySet.value = "database";

    studySet.addEventListener("change", function () {
        if (studySets[studySet.value]) {
            flashcards = studySets[studySet.value];
            currentCard = 0;
            reviewedCards.clear();
            displayCard();
            updateProgress();
        } else {
            studySet.value = "database";
            flashcards = studySets.database;
            currentCard = 0;
            reviewedCards.clear();
            displayCard();
            updateProgress();
        }
    });
}
    displayCard();
    updateProgress();
}


// =============================
// Shared API configuration and request helper
// =============================
const STUDYTRACK_API_BASE_URL = (
    window.STUDYTRACK_API_BASE_URL || window.location.origin
).replace(/\/$/, "");

const GEMINI_SESSION_KEY = "studyTrackGeminiApiKey";

async function requestStudyTrackApi(endpoint, options = {}) {
    const headers = {
        ...(options.headers || {})
    };

    if (options.body && !headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
    }

    // Personal API keys are attached only to this app's AI endpoints.
    if (endpoint.startsWith("/api/ai/")) {
        const personalApiKey = sessionStorage.getItem(GEMINI_SESSION_KEY);
        if (personalApiKey) {
            headers["x-gemini-api-key"] = personalApiKey;
        }
    }

    const response = await fetch(`${STUDYTRACK_API_BASE_URL}${endpoint}`, {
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
        setFormMessage(message, "Creating your StudyTrack account...");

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
            await requestStudyTrackApi("/api/auth/login", {
                method: "POST",
                body: JSON.stringify({ username, password })
            });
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
const protectedPages = new Set(["dashboard.html", "flashcards.html", "quiz.html"]);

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
    // The current dashboard includes one sample database study set.
    studySetCount.textContent = "1";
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

    const hasPersonalKey = Boolean(sessionStorage.getItem(GEMINI_SESSION_KEY));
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
        geminiKeyInput.value = "";
        updateGeminiKeyStatus("Your personal Gemini API key is saved for this tab.");
    });
}

if (removeGeminiKeyButton) {
    removeGeminiKeyButton.addEventListener("click", function () {
        sessionStorage.removeItem(GEMINI_SESSION_KEY);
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
            ? "Correct"
            : `Incorrect — Correct answer: ${result.options[result.correctOption]}`;
        outcome.style.fontWeight = "600";

        const explanation = document.createElement("p");
        explanation.textContent = `Explanation: ${result.explanation}`;

        card.append(heading, outcome, explanation);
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
            questionCount: Number(document.getElementById("question-count").value),
            difficulty: document.getElementById("difficulty").value
        };

        if (!requestBody.topic || !requestBody.studyMaterial) {
            setFormMessage(quizMessage, "Enter a topic and your study material first.", true);
            return;
        }

        generateButton.disabled = true;
        generateButton.textContent = "Generating quiz...";
        quizMessage.textContent = "Gemini is creating questions from your study material. This may take a few seconds.";
        quizMessage.style.color = "#0866e8";
        quizSection.hidden = true;
        quizResult.hidden = true;

        try {
            const payload = await requestStudyTrackApi("/api/ai/quizzes/generate", {
                method: "POST",
                body: JSON.stringify(requestBody)
            });

            activeQuiz = payload.quiz;
            displayQuestions(activeQuiz);
            quizSection.hidden = false;
            submitQuiz.disabled = false;
            setFormMessage(quizMessage, `Generated ${activeQuiz.questionCount} questions for ${activeQuiz.topic}.`);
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

            displayQuestionReview(result.questionResults);
            quizResult.hidden = false;

            const completedQuizzes = Number(sessionStorage.getItem("quizCount") || 0) + 1;
            const previousTotal = Number(sessionStorage.getItem("totalScore") || 0);
            sessionStorage.setItem("quizCount", String(completedQuizzes));
            sessionStorage.setItem("totalScore", String(previousTotal + result.score));
            sessionStorage.setItem("studyRecommendation", result.recommendations.join(" "));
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

// Manual Flashcard Creation
const manualForm = document.getElementById("manual-form");
const createManual = document.getElementById("create-manual");
const addCard = document.getElementById("add-card");
const cancelManual = document.getElementById("cancel-manual");
const flashcardInputs = document.getElementById("flashcard-inputs");

if (createManual && manualForm) {
    createManual.addEventListener("click", function () {
        manualForm.hidden = false;
    });

    cancelManual.addEventListener("click", function () {
        manualForm.hidden = true;
    });

    addCard.addEventListener("click", function () {
        const newCard = document.createElement("div");

        newCard.innerHTML = `
            <div class="form-group">
                <label>Question</label>
                <input type="text" class="card-question"
                    placeholder="Enter your question" required>
            </div>

            <div class="form-group">
                <label>Answer</label>
                <input type="text" class="card-answer"
                    placeholder="Enter your answer" required>
            </div>
        `;

        flashcardInputs.appendChild(newCard);
    });
}
// Save Custom Study Set
const manualFlashcardForm = document.getElementById("manual-flashcard-form");

if (manualFlashcardForm) {
    manualFlashcardForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const setName = document.getElementById("set-name").value.trim();
        const questions = document.querySelectorAll(".card-question");
        const answers = document.querySelectorAll(".card-answer");

        const newFlashcards = [];

        questions.forEach((question, index) => {
            newFlashcards.push({
                question: question.value.trim(),
                answer: answers[index].value.trim()
            });
        });

        if (!setName || newFlashcards.some(card => !card.question || !card.answer)) {
            alert("Please complete all fields.");
            return;
        }

        const setId = "custom-" + Date.now();
        studySets[setId] = newFlashcards;

        const option = document.createElement("option");
        option.value = setId;
        option.textContent = setName;

        studySet.appendChild(option);
        studySet.value = setId;
        studySet.dispatchEvent(new Event("change"));

        manualFlashcardForm.reset();
        manualForm.hidden = true;
    });
}

// Create Flashcards from Notes
const notesForm = document.getElementById("notes-form");
const createNotes = document.getElementById("create-notes");
const cancelNotes = document.getElementById("cancel-notes");
const notesFlashcardForm = document.getElementById("notes-flashcard-form");

if (createNotes && notesForm) {
    createNotes.addEventListener("click", function () {
        manualForm.hidden = true;
        notesForm.hidden = false;
    });

    cancelNotes.addEventListener("click", function () {
        notesForm.hidden = true;
    });

    createManual.addEventListener("click", function () {
        notesForm.hidden = true;
    });

    notesFlashcardForm.addEventListener("submit", function (event) {
        event.preventDefault();
        alert("AI flashcard generation is not connected yet.");
    });
}
// Generate Flashcards with AI
const aiForm = document.getElementById("ai-form");
const createAI = document.getElementById("create-ai");
const cancelAI = document.getElementById("cancel-ai");
const aiFlashcardForm = document.getElementById("ai-flashcard-form");

if (createAI && aiForm) {
    createAI.addEventListener("click", function () {
        manualForm.hidden = true;
        notesForm.hidden = true;
        aiForm.hidden = false;
    });

    cancelAI.addEventListener("click", function () {
        aiForm.hidden = true;
    });

    createManual.addEventListener("click", function () {
        aiForm.hidden = true;
    });

    createNotes.addEventListener("click", function () {
        aiForm.hidden = true;
    });

    aiFlashcardForm.addEventListener("submit", function (event) {
        event.preventDefault();
        alert("AI flashcard generation is not connected yet.");
    });
}
