# MindVault

MindVault is a web-based study application. Students can create an account, upload study notes, generate Gemini flashcards and quizzes, submit answers for automatic grading, and receive feedback and study recommendations. If the notes are unrelated or do not provide enough detail, students can choose to add a short Wikipedia topic summary to a generation request.

**Live app:** [Open MindVault](https://your-service-name.onrender.com) <!-- Replace with the public URL from the Render dashboard. -->

The project has two main parts:

- **Frontend:** Static HTML pages, shared CSS, and browser JavaScript provide the account and study experience.
- **Backend:** Node.js and Express handle accounts, sessions, MongoDB storage, note processing, Gemini requests, and quiz grading.

The Express backend serves the frontend and API from the same origin. This allows browser requests to use the app's session cookie.

---

## Features

- Account registration, login, and email-based password reset.
- Password hashing with `bcryptjs` and MongoDB-backed login sessions.
- Protected dashboard, flashcard, and AI quiz pages.
- Private PDF, TXT, and Markdown note uploads. Text is extracted from text-based PDFs and stored in MongoDB.
- Saved AI flashcard sets with reveal, previous, next, review progress, and cited sources.
- AI-generated multiple-choice quizzes with easy, medium, and hard difficulty.
- Five, ten, or fifteen cards per flashcard set and questions per quiz.
- Note relevance and sufficiency checks before content generation.
- Optional, student-approved Wikipedia research when notes are insufficient or off-topic.
- Server-side validation of Gemini's structured responses.
- Correct quiz answers remain on the server until the student submits the quiz.
- Automatic grading, answer review, explanations, feedback, weak-topic identification, and recommendations.
- Quiz records and attempts associated with the signed-in user.
- Personal Gemini API keys or an optional server-wide Gemini key.
- Rate limits for authentication, AI generation, and quiz submissions.

---

## Technology Stack

### Frontend

- HTML5 and CSS3
- Browser JavaScript and Fetch API
- Browser `sessionStorage` for the personal Gemini key and flashcard review progress

### Backend

- Node.js 20.19 or later and Express 5
- MongoDB and Mongoose
- `express-session` and `connect-mongo` for persistent sessions
- `bcryptjs` for password hashing
- `express-rate-limit` for request rate limiting
- `multer` and `pdf-parse` for bounded uploads and text extraction
- `helmet` for HTTP security headers
- `dotenv` for environment variables
- Nodemailer for SMTP password-reset email

### AI integration

- Google Gemini Developer API `generateContent` REST endpoint
- Node.js built-in `fetch`; the project does not use the `@google/genai` npm SDK
- Schema-constrained JSON responses with server-side validation
- Wikipedia's public API for optional research after the student approves it

Gemini assesses the submitted notes and generates study content in a model request. When the student approves additional research, MindVault retrieves relevant Wikipedia page extracts using only the requested topic, then provides the research summary and notes to Gemini. The generated set includes source links.

---

# Frontend

The frontend is in `Frontend/`. Its HTML pages share `style.css` and `script.js`.

## Frontend pages

| File | Purpose |
|---|---|
| `Frontend/index.html` | Public landing page with links to sign-up and login. |
| `Frontend/signup.html` | Account registration form. |
| `Frontend/login.html` | Login form. |
| `Frontend/forgot-password.html` | Password-reset email request form. |
| `Frontend/reset-password.html` | Set a new password from a reset link. |
| `Frontend/dashboard.html` | Username, saved-note count, quiz progress, scores, and history. |
| `Frontend/flashcards.html` | Note library, flashcard generation, saved sets, sources, and review. |
| `Frontend/quiz.html` | Quiz generation, answer submission, grading, and review. |

## Frontend supporting files

| File | Purpose |
|---|---|
| `Frontend/script.js` | Sends API requests; handles sessions, notes, flashcards, quizzes, dashboard data, Gemini keys, and account forms. |
| `Frontend/style.css` | Shared styling for navigation, forms, dashboard, flashcards, quizzes, and responsive layouts. |

The frontend sends requests with `credentials: "include"` to use the Express session cookie. Protected pages check `/api/auth/me` and redirect to login when no valid session exists. Personal Gemini keys are attached only to `/api/ai/` requests in the `x-gemini-api-key` header. Flashcard review progress is kept in the current browser tab.

---

# Backend

The backend is in `Backend/`. It connects to MongoDB before listening, configures Express sessions and security middleware, serves the frontend, and mounts authentication, note, and AI routes.

## Backend folder structure

```text
Backend/
├── models/
│   ├── FlashcardSet.js
│   ├── Note.js
│   ├── Quiz.js
│   └── User.js
├── routes/
│   ├── ai.js
│   ├── auth.js
│   └── notes.js
├── scripts/
│   └── createTestAccount.js
├── services/
│   └── geminiService.js
├── utils/
│   └── aiValidation.js
├── package.json
├── package-lock.json
└── server.js
```

## Backend files and responsibilities

| File | Purpose |
|---|---|
| `Backend/server.js` | Configures Express, Helmet, request parsing, MongoDB sessions, API routes, health check, static frontend serving, and startup. |
| `Backend/routes/auth.js` | Account creation, login, password reset, current-user lookup, logout, and authentication rate limits. |
| `Backend/routes/notes.js` | Lists, uploads, extracts text from, and deletes the signed-in user's notes. |
| `Backend/routes/ai.js` | Generates and saves flashcards and quizzes, checks ownership, grades answers, and returns history and progress. |
| `Backend/services/geminiService.js` | Sends schema-constrained Gemini requests, validates generated content, and performs optional Wikipedia research. |
| `Backend/utils/aiValidation.js` | Validates generation preferences, selected note input, and quiz answers. |
| `Backend/models/User.js` | User credentials and hashed password-reset token fields. |
| `Backend/models/Note.js` | Extracted note text, filename, title, and owner ID. |
| `Backend/models/FlashcardSet.js` | Saved flashcards, difficulty, owner ID, and sources. |
| `Backend/models/Quiz.js` | Quiz questions, server-side answer keys, sources, and attempts. |
| `Backend/scripts/createTestAccount.js` | Creates or resets the course demo account. |

Uploaded files are processed in memory. The backend stores extracted note text, not the original file. Uploads are limited to 4 MB and extracted note text to 120,000 characters. Scanned PDFs need OCR before upload.

---

## How the frontend and backend work together

### Account registration and login

1. A student submits the sign-up or login form.
2. `Frontend/script.js` sends the request to `/api/auth/`.
3. `Backend/routes/auth.js` validates the input and reads or writes the user in MongoDB.
4. Passwords are stored as bcrypt hashes.
5. On successful login, Express creates a session and sends the `studytrack.sid` cookie.
6. Protected pages check `/api/auth/me` before showing account-specific features.

Password-reset links are single-use and expire after 30 minutes. Only the reset-token hash is stored in MongoDB. Reset email is sent through configured SMTP settings.

### AI quiz generation

1. The student selects saved notes or provides supplemental study material and a topic.
2. The backend verifies ownership of selected notes and checks the request limits.
3. Gemini assesses note relevance and sufficiency and, when the notes support it, generates the requested questions as structured JSON.
4. If the notes are insufficient or unrelated, the UI offers the student an option to approve additional research. Approved research uses the topic to retrieve a short Wikipedia summary.
5. The backend validates the generated questions and saves the quiz, sources, and private answer key in MongoDB.
6. The browser receives the quiz questions and options. The answer key and explanations are withheld until submission.

### Flashcard generation

Flashcards use the same note ownership, relevance assessment, optional research, and response validation flow as quizzes. Saved sets and citations are scoped to their owner. Review progress is stored in the browser tab.

### Quiz grading and feedback

The student submits one selected option for each question. The backend validates the answers, grades them against the stored answer key, records the attempt, and returns the score and answer review. Gemini provides feedback and recommendations when available; if that optional request fails, the calculated grade and fallback recommendations are still returned.

---

# Authentication API

Authentication routes are mounted at `/api/auth`.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/auth/signup` | Create an account. |
| `POST` | `/api/auth/login` | Verify credentials and start a session. |
| `POST` | `/api/auth/forgot-password` | Request a single-use password-reset link. |
| `POST` | `/api/auth/reset-password` | Set a password using a valid reset token. |
| `GET` | `/api/auth/me` | Return the signed-in user. |
| `POST` | `/api/auth/logout` | Destroy the session and clear its cookie. |

Signup validation requires a 3–30 character username using letters, numbers, or underscores; an email address up to 254 characters; and a password of at least 8 characters and no more than 72 UTF-8 bytes. Authentication and password-reset routes are rate-limited.

---

# AI API

All `/api/ai/` endpoints require a signed-in session. Requests can include a personal Gemini key in `x-gemini-api-key`; otherwise the server uses `GEMINI_API_KEY` when configured.

## Manage uploaded notes

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/notes` | List the signed-in user's notes. |
| `POST` | `/api/notes/upload` | Upload a PDF, TXT, or Markdown note as multipart field `note`. |
| `DELETE` | `/api/notes/:noteId` | Delete an owned note. |

The AI routes verify that selected notes belong to the signed-in user before using their text.

## Generate a quiz

`POST /api/ai/quizzes/generate`

Example request:

```json
{
  "topic": "Database systems",
  "studyMaterial": "A primary key uniquely identifies each row in a table.",
  "noteIds": [],
  "questionCount": 5,
  "difficulty": "medium"
}
```

The request accepts a topic of 1–120 characters, up to five saved note IDs, and supplemental study material. Combined study material is limited to 15,000 characters; supplemental text must contain at least 20 characters when no saved notes are selected. `questionCount` must be 5, 10, or 15, and `difficulty` must be `easy`, `medium`, or `hard`.

The response includes quiz and question IDs, question text, answer options, topic labels, and sources. Correct answers and explanations are not returned until the quiz is submitted.

## Quiz history and progress

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/ai/quizzes/history` | Return up to 100 recent attempts and the best score. |
| `GET` | `/api/ai/quizzes/progress` | Return attempt count, average score, and latest recommendations. |

## Generate and retrieve flashcards

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/ai/flashcards/generate` | Generate and save a set using a topic, selected notes and/or supplemental material, card count, and difficulty. |
| `GET` | `/api/ai/flashcards` | List the signed-in user's saved sets. |
| `GET` | `/api/ai/flashcards/:setId` | Retrieve an owned set and its sources. |

Flashcard generation accepts 5, 10, or 15 cards and uses the same topic, difficulty, note-selection, and material-size limits as quiz generation.

## Submit quiz answers

`POST /api/ai/quizzes/:quizId/submit`

Example request:

```json
{
  "answers": [
    {
      "questionId": "QUESTION_MONGODB_ID",
      "selectedOption": 0
    }
  ]
}
```

`selectedOption` is a zero-based index from 0 to 3. The submission must include one valid answer for every quiz question. The backend verifies quiz ownership, calculates the grade, saves the attempt, and returns the answer review and feedback.

## Health check

`GET /api/health` returns HTTP 200 when MongoDB is connected and HTTP 503 when it is disconnected.

---

# Gemini API Key Configuration

Students can enter a personal Gemini API key in the **Gemini API Key** section of `Frontend/quiz.html` or `Frontend/flashcards.html`. A key can be created in [Google AI Studio](https://aistudio.google.com/apikey).

- A personal key takes priority over the optional server key in `GEMINI_API_KEY`.
- The browser sends the personal key only to `/api/ai/` endpoints; the backend forwards it to Google in the `x-goog-api-key` header.
- Personal keys are stored in the current tab's `sessionStorage` and are not stored in the user record, quiz record, or Express session.
- Logout clears the browser's `sessionStorage`.

---

# MongoDB Data Model

Mongoose manages users, notes, flashcard sets, and quizzes in the database selected by `DB_NAME` (default: `studytrack`). `connect-mongo` stores Express sessions in the `sessions` collection.

## `users` collection

| Field | Type | Purpose |
|---|---|---|
| `username` | String | Required, unique, lowercase username. |
| `email` | String | Required, unique, lowercase email address. |
| `passwordHash` | String | bcrypt password hash. |
| `passwordResetTokenHash` | String | Optional hash of the one-time reset token. |
| `passwordResetExpiresAt` | Date | Expiration time for the reset token. |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps. |

## `notes` collection

Stores each owner's extracted note text, title, original filename, and creation time.

## `flashcardsets` collection

Stores the owner's generated cards, topic, difficulty, creation time, and web sources.

## `quizzes` collection

| Field | Type | Purpose |
|---|---|---|
| `userId` | ObjectId | Owner of the quiz. |
| `title`, `topic`, `difficulty` | String | Quiz title and study settings. |
| `questions` | Array | Question text, four options, server-side correct answer, explanation, and topic. |
| `sources` | Array | Web source titles and links used for the quiz. |
| `attempts` | Array | Submitted options, score, feedback, topics to improve, and recommendations. |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps. |

## `sessions` collection

Managed by `connect-mongo` and used to keep signed-in users' Express sessions.
