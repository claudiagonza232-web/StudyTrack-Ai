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
    signupForm.addEventListener("submit", async function (event) {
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
        if (password.length < 8 || password.length > 72) {
    signupMessage.textContent = "Password must be between 8 and 72 characters.";
    signupMessage.style.color = "red";
    return;
}
        if (password !== confirmPassword){
            signupMessage.textContent = "Passwords do not match.";
            signupMessage.style.color = "red";
            return;
        }
        //Backend signup intergration goes here 

        try {
    const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        credentials: "include",
        body: JSON.stringify({
            username,
            email,
            password
        })
    });

    const data = await response.json();

    if (response.ok) {
        window.location.href = "login.html";
    } else {
        signupMessage.textContent = data.message;
        signupMessage.style.color = "red";
    }
} catch (error) {
    signupMessage.textContent = "Unable to connect to the server.";
    signupMessage.style.color = "red";
}
    });
}

//=============================
//Login Functionality
//=============================

const loginForm = document.getElementById("login-form");
if(loginForm){
    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const username = document.getElementById("username").value.trim();
        const password = document.getElementById("password").value;

        const loginMessage = document.getElementById("login-message");

        if(!username || !password){
            loginMessage.textContent = "Please fill in all fields.";
            loginMessage.style.color = "red";
            return;
        }

try {
    const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        credentials: "include",
        body: JSON.stringify({
            username,
            password
        })
    });

    const data = await response.json();

    if (response.ok) {
        window.location.href = "dashboard.html";
    } else {
        loginMessage.textContent = data.message || "Login failed.";
        loginMessage.style.color = "red";
    }
} catch (error) {
    loginMessage.textContent = "Unable to connect to the server.";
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

async function checkAuthentication() {
    try {
        const response = await fetch("/api/auth/me", {
            method: "GET",
            credentials: "include"
        });

        if (!response.ok) {
            window.location.href = "login.html";
            return;
        }

        const data = await response.json();

        if (studentName) {
            studentName.textContent = data.user.username;
        }

    } catch (error) {
        window.location.href = "login.html";
    }
}

if (studentName || cardContent || document.getElementById("quiz-form")) {
    checkAuthentication();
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

// Sample quiz questions 
const sampleQuizQuestions = [
    {
        question: "What does SQL stand for?",
        options: ["Structured Query Language", "Simple Query Language", "Structured Question Language", "Simple Question Language"],
        correctAnswer: 0,
        topic: "SQL"
    },
    {
        question: "What uniquely identifies a record?",
        options: ["Foreign Key", "Primary Key", "Unique Key", "Composite Key"],
        correctAnswer: 1,
        topic: "Primary Key"
    },
    {
        question: "Which command retrives data?",
        options:["Delete", "UPDATE", "SELECT"],
        correctAnswer: 2,
        topic: "SQL Command"    
    }
];

// Quiz Functionality
const quizForm = document.getElementById("quiz-form");
const quizSection = document.getElementById("quiz-section");
const quizQuestion = document.getElementById("quiz-questions");
const quizResult = document.getElementById("quiz-results");
const submitQuiz = document.getElementById("submit-quiz");
const retryQuiz = document.getElementById("retake-quiz");

if(quizForm){
    quizForm.addEventListener("submit", function(event){
        event.preventDefault();
       quizSection.hidden = false;
       quizResult.hidden = true;
       submitQuiz.disabled = false;
       
       document.getElementById("quiz-message").textContent = "Demo mode: 3 sample questions.";

       displayQuestions();
    });
}
function displayQuestions() {
    document.getElementById("question-counter").textContent =
    `Total Questions: ${sampleQuizQuestions.length}`;

    quizQuestion.innerHTML = sampleQuizQuestions.map((q, i) => `
         <div class="question-card">
             <h3>${i + 1}. ${q.question}</h3>

             ${q.options.map((option, j) => `
                 <label class="answer-option">
                     <input type="radio" name="question-${i}" value="${j}">
                     ${option}
                 </label>
             `).join("")}
         </div>
    `).join("");
  }

  //quiz results and progress

  if(submitQuiz){
      submitQuiz.addEventListener("click", function(){
          let correct = 0;
          let weakTopics = [];
          for (let i = 0; i < sampleQuizQuestions.length; i++) {
              const answer = document.querySelector(
                `input[name="question-${i}"]:checked`
              );
              if(!answer){
                alert("Please answer all questions.");
                return;
              }
              if (Number(answer.value) === sampleQuizQuestions[i].correctAnswer){
                correct++;
              } else {
                weakTopics.push(sampleQuizQuestions[i].topic);
              }
              }

        const score = Math.round(
            correct / sampleQuizQuestions.length * 100
        );

        const recommendation = weakTopics.length
        ? "Review " + weakTopics.join(", ")
        : "Great job! Try more advanced questions.";

        document.getElementById("quiz-score").textContent = score + "%";
        document.getElementById("quiz-feedback").textContent =
         `${correct} out of ${sampleQuizQuestions.length} correct`;

         document.getElementById("topics-to-improve").textContent = weakTopics.join(", ") || "None";
         document.getElementById("quiz-recommendations").textContent = recommendation;

         quizResult.hidden = false;
         submitQuiz.disabled = true;

         sessionStorage.setItem("quizCount", Number(sessionStorage.getItem("quizCount") || 0) + 1);
         sessionStorage.setItem("totalScore", Number(sessionStorage.getItem("totalScore") || 0) + score);
         sessionStorage.setItem("studyRecommendation", recommendation);
    });
}

//Retry
if(retryQuiz){
    retryQuiz.addEventListener("click", function(){
        quizResult.hidden = true; 
        submitQuiz.disabled = false;
        displayQuestions();
    });
}

//logout 

// Logout Functionality

const logoutButton = document.getElementById("logout-button");

if (logoutButton) {
    logoutButton.addEventListener("click", async function(event) {
        event.preventDefault();

        try {
            const response = await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "include"
            });

            if (response.ok) {
                sessionStorage.clear();
                window.location.href = "login.html";
            } else {
                alert("Logout failed. Please try again.");
            }
        } catch (error) {
            alert("Unable to connect to the server.");
        }
    });
}
        



