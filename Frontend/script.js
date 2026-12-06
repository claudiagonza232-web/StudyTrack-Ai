//Flashcard Study Material 

const flashcards = [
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
    if(studySet) {
        studySet.value = "database";
        studySet.addEventListener("change", function () {
            if (studySet.value === "database") {
                currentCard = 0;
                reviewedCards.clear();
                displayCard();
                updateProgress();
            }else{
                studySet.value = "database";

            }
        });
    }
    displayCard();
    updateProgress();
}


//=============================
//Signup from validation
//=============================

const signupForm = document.getElementById("signup-form");
if(signupForm){
    signupForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const username =
            document.getElementById("username").value.trim();
        const email =
            document.getElementById("email").value.trim();
        const password =
            document.getElementById("password").value;

        const confirmPassword =
            document.getElementById("confirm-password").value;

        const signupMessage = document.getElementById("signup-message");

        if(!username || !email || !password || !confirmPassword){
            signupMessage.textContent = "Please fill in all fields.";
            signupMessage.style.color = "red";
            return;
        }
        if (password.length < 6){
            signupMessage.textContent = "Password must be at least 6 characters long.";
            signupMessage.style.color = "red";
            return;
        }
        if (password !== confirmPassword){
            signupMessage.textContent = "Passwords do not match.";
            signupMessage.style.color = "red";
            return;
        }
        //Backend signup intergration goes here 

        signupMessage.textContent = "Validation successful. Account registration is not connected yet";
        signupMessage.style.color = "#0866e8";
    });
}

//=============================
//Login Functionality
//=============================

const loginForm = document.getElementById("login-form");
if(loginForm){
    loginForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const username = document.getElementById("username").value.trim();
        const password = document.getElementById("password").value;

        const loginMessage = document.getElementById("login-message");

        if(!username || !password){
            loginMessage.textContent = "Please fill in all fields.";
            loginMessage.style.color = "red";
            return;
        }
        // Temp demonstration account
        // Replace with backend authentication before deployment

        if(username === "test" && password === "test"){
            sessionStorage.setItem("demoUsername", username);
            window.location.href = "dashboard.html";
        }else{
            loginMessage.textContent = "Demo account only. Real authentication is not connected yet.";
            loginMessage.style.color = "red";
        }
    });
}

//================
//Dashboard Functionality
//================

const studentName = document.getElementById("student-name");
const studySetCount = document.getElementById("study-set-count");
const quizCount = document.getElementById("quizzes-taken-count");
const averageScore = document.getElementById("progress-count");
const aiRecommendation = document.getElementById("ai-recommendation");

if(studentName){
    const savedUsername = sessionStorage.getItem("demoUsername");
    studentName.textContent = savedUsername || "Student";
}

if(studySetCount){
    // One sample database study set
    studySetCount.textContent = "1";
}
if (quizCount){
    quizCount.textContent = sessionStorage.getItem("quizCount") || "0";
}
if(averageScore){
    const completedQuizzes = Number(sessionStorage.getItem("quizCount")|| 0);
    const totalScore = Number(sessionStorage.getItem("totalScore") || 0);
    if(completedQuizzes > 0){
        averageScore.textContent = (totalScore / completedQuizzes) + "%";
    } else {
        averageScore.textContent = "-";
    }
}
if (aiRecommendation) {

    const recommendation =
        sessionStorage.getItem("studyRecommendation");

    if (recommendation) {

        aiRecommendation.textContent = recommendation;
    }
}

//=============================
// Gemini AI Quiz Integration
//=============================

// The backend also serves the Frontend folder, so the default URL is the
// current origin. Set window.STUDYTRACK_API_BASE_URL before script.js only
// when the frontend and backend are hosted on different origins.
const STUDYTRACK_API_BASE_URL = (
    window.STUDYTRACK_API_BASE_URL || window.location.origin
).replace(/\/$/, "");

const quizForm = document.getElementById("quiz-form");
const quizSection = document.getElementById("quiz-section");
const quizQuestion = document.getElementById("quiz-questions");
const quizResult = document.getElementById("quiz-results");
const submitQuiz = document.getElementById("submit-quiz");
const retryQuiz = document.getElementById("retake-quiz");
let activeQuiz = null;

// Personal Gemini API key settings. The key is kept in sessionStorage only;
// it is never written to the StudyTrack database or included in page markup.
const geminiKeyForm = document.getElementById("gemini-key-form");
const geminiKeyInput = document.getElementById("gemini-api-key");
const removeGeminiKeyButton = document.getElementById("remove-gemini-key");
const geminiKeyStatus = document.getElementById("gemini-key-status");
const geminiKeyMessage = document.getElementById("gemini-key-message");
const GEMINI_SESSION_KEY = "studyTrackGeminiApiKey";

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
            geminiKeyMessage.textContent = "Paste your Gemini API key before saving.";
            geminiKeyMessage.style.color = "#b42318";
            geminiKeyInput.focus();
            return;
        }

        if (apiKey.length > 512 || /[\r\n]/.test(apiKey)) {
            geminiKeyMessage.textContent = "Please enter a valid API key without line breaks.";
            geminiKeyMessage.style.color = "#b42318";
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

async function requestStudyTrackApi(endpoint, options = {}) {
    const requestHeaders = {
        "Content-Type": "application/json",
        ...(options.headers || {})
    };

    // Only attach the personal key to this app's AI endpoints, never auth or
    // other requests. HTTPS protects the key while it travels to the server.
    if (endpoint.startsWith("/api/ai/")) {
        const personalApiKey = sessionStorage.getItem(GEMINI_SESSION_KEY);
        if (personalApiKey) {
            requestHeaders["x-gemini-api-key"] = personalApiKey;
        }
    }

    const response = await fetch(`${STUDYTRACK_API_BASE_URL}${endpoint}`, {
        credentials: "include",
        ...options,
        headers: requestHeaders
    });

    let payload;
    try {
        payload = await response.json();
    } catch {
        throw new Error("The server returned an unreadable response.");
    }

    if (!response.ok) {
        throw new Error(payload.message || "The request could not be completed.");
    }

    return payload;
}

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
            quizMessage.textContent = "Enter a topic and your study material first.";
            quizMessage.style.color = "#b42318";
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
            quizMessage.textContent = `Generated ${activeQuiz.questionCount} questions for ${activeQuiz.topic}.`;
            quizMessage.style.color = "#067647";
        } catch (error) {
            quizMessage.textContent = error.message;
            quizMessage.style.color = "#b42318";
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
                const quizMessage = document.getElementById("quiz-message");
                quizMessage.textContent = `Please answer question ${index + 1} before submitting.`;
                quizMessage.style.color = "#b42318";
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
            const quizMessage = document.getElementById("quiz-message");
            quizMessage.textContent = error.message;
            quizMessage.style.color = "#b42318";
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

//logout

const logoutButton = document.getElementById("logout-button");
if (logoutButton) {
    logoutButton.addEventListener("click", async function (event) {
        event.preventDefault();
        try {
            await fetch(`${STUDYTRACK_API_BASE_URL}/api/auth/logout`, {
                method: "POST",
                credentials: "include"
            });
        } catch (error) {
            console.warn("Logout request could not reach the server:", error.message);
        } finally {
            sessionStorage.clear();
            window.location.href = "login.html";
        }
    });
}