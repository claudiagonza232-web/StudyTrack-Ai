# StudyTrack AI

StudyTrack AI is a study-support web application. Students can review flashcards, create AI-generated practice quizzes from their own notes, receive quiz feedback, and monitor basic study activity.

## Technology

- **Frontend:** HTML, CSS, and vanilla JavaScript
- **Backend:** Node.js and Express 5 (CommonJS)
- **Database:** MongoDB with Mongoose
- **Authentication:** `express-session`, MongoDB-backed sessions, and `bcryptjs` password hashing
- **Generative AI:** Google Gemini API (`gemini-3.8-flash` by default)
- **AI transport:** Gemini `generateContent` REST API using Node's built-in `fetch`

Students can enter their own Gemini API key in the **Gemini API Key** panel on the AI Quizzes page. The key is held in that browser tab's `sessionStorage` and sent to the StudyTrack backend in an `x-gemini-api-key` request header only when an AI endpoint is called. The app does not save a personal key in the user's account or MongoDB. A server-wide `GEMINI_API_KEY` can optionally be configured as a fallback. Never commit a real API key or `.env` file to GitHub.

## Features currently implemented

- Signup, login, current-user, and logout backend endpoints
- User model stores username, email, and a password hash (not the raw password)
- MongoDB-backed login sessions
- Dashboard, sample database flashcards, and AI quiz interface
- Gemini-generated multiple-choice quizzes based on a student's topic and supplied notes
- Quiz difficulty selection (easy, medium, hard)
- Five, ten, or fifteen generated questions per quiz
- Structured JSON generation and server-side validation of model output
- Server-side answer keys and grading; correct answers are not sent to the browser before submission
- AI-generated feedback, topics to improve, and concrete study recommendations
- Quiz and attempt persistence associated with the signed-in user
- Request limits on AI quiz generation and submissions
- Personal Gemini API key input in the AI Quizzes page; the key can be removed at any time and is cleared on logout/tab close
- Optional server-wide Gemini key fallback for deployments that provide a shared key
- Unit tests for AI request and answer validation

**Frontend integration note:** the AI quiz page calls the authenticated AI endpoints. The signup/login forms in the current frontend still need to be connected to the existing `/api/auth` routes by the frontend team. Until that is completed, a user must establish a backend session (for example, by calling the login endpoint) before using the AI endpoints.

## Project structure

```text
StudyTrack-Ai/
├── Backend/
│   ├── models/
│   │   ├── User.js
│   │   └── Quiz.js
│   ├── routes/
│   │   ├── auth.js
│   │   └── ai.js
│   ├── services/
│   │   └── geminiService.js
│   ├── utils/
│   │   └── aiValidation.js
│   ├── tests/
│   │   └── aiValidation.test.js
│   ├── .env.example
│   ├── package.json
│   └── server.js
├── Frontend/
│   ├── index.html
│   ├── login.html
│   ├── signup.html
│   ├── dashboard.html
│   ├── flashcards.html
│   ├── quiz.html
│   ├── script.js
│   └── style.css
└── README.md