# StudyTrack AI

StudyTrack AI is a student study application with account registration, login, sample flashcards, AI-generated multiple-choice quizzes, server-side grading, and personalized feedback. The backend uses Express, MongoDB, sessions, and the Google Gemini Developer API.

## Features

- Account signup and login with bcrypt password hashing.
- MongoDB-backed express sessions.
- Session-protected dashboard, flashcards, and AI quiz pages.
- Gemini-generated multiple-choice quizzes based on student-provided notes.
- Easy, medium, and hard quiz difficulty.
- Five, ten, or fifteen questions per quiz.
- Structured Gemini JSON responses with server-side validation.
- Correct answers and explanations remain on the server until the quiz is submitted.
- Automatic grading, answer review, AI feedback, weak-topic identification, and recommendations.
- Quiz records and attempts stored in MongoDB and associated with the signed-in user.
- Personal Gemini API key field on the AI Quizzes page. The key is kept in the current browser tab's `sessionStorage`, sent only with AI requests, and never saved to the StudyTrack account or MongoDB.
- Optional server-wide `GEMINI_API_KEY` fallback.
- Request rate limits and bounded retry handling for temporary Gemini errors.
- Automated tests for request validation, answer validation, Gemini request format, key priority, retry behavior, and response validation.

## Technology

- Node.js 20.19 or later
- Express 5
- MongoDB with Mongoose
- `express-session` and `connect-mongo`
- Google Gemini Developer API `generateContent` REST endpoint
- Browser HTML, CSS, and JavaScript

The Gemini service uses Node's built-in `fetch`; this implementation does not require the `@google/genai` npm package. The Gemini request uses the GenerateContent REST format with `generationConfig.responseMimeType` set to `application/json` and `generationConfig.responseJsonSchema`. The schema uses Gemini's uppercase schema enum values such as `OBJECT`, `STRING`, `ARRAY`, and `INTEGER`. Gemini 3.8 Flash does not accept the legacy temperature setting, so the request leaves it unset and uses the model default.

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
│   ├── scripts/
│   │   └── createTestAccount.js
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
```

## Setup and run locally

1. Install Node.js 20.19 or later and npm.
2. In a terminal, go to the backend directory:

   ```bash
   cd Backend
   npm install
   ```

3. Create `Backend/.env` by copying `.env.example`:

   ```bash
   cp .env.example .env
   ```

4. Set the environment variables:

   | Variable | Required | Purpose |
      |---|---|---|
   | `MONGO_URI` | Yes | MongoDB connection string |
   | `DB_NAME` | No | MongoDB database name; defaults to `studytrack` |
   | `SESSION_SECRET` | Yes | Random secret of at least 32 characters |
   | `GEMINI_API_KEY` | No | Optional shared Gemini key used when a personal key is not supplied |
   | `GEMINI_MODEL` | No | Model name; defaults to `gemini-3.8-flash` |
   | `PORT` | No | Server port; defaults to `3000` |
   | `NODE_ENV` | No | Use `production` for the hosted deployment |

   Generate a session secret:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

5. Start the application:

   ```bash
   npm run dev
   ```

6. Open `http://localhost:3000/` in a browser. The Express server serves the `Frontend` directory, so the frontend and API use the same origin and session cookies work without a separate CORS configuration.

## Authentication API

All account routes are mounted at `/api/auth`.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/auth/signup` | Create a new account |
| `POST` | `/api/auth/login` | Verify credentials and create a session |
| `GET` | `/api/auth/me` | Return the current signed-in user |
| `POST` | `/api/auth/logout` | Destroy the login session |

Signup requires:

- Username: 3–30 letters, numbers, or underscores.
- Valid email address, at most 254 characters.
- Password: at least 8 characters and at most 72 UTF-8 bytes (bcrypt's limit).

The frontend signup and login forms call these routes. Dashboard, flashcard, and quiz pages check `/api/auth/me`; AI endpoints independently enforce authentication on the backend.

### Required course test account

The course submission instructions request a test login with username `test` and password `test`. Since normal signup intentionally requires stronger passwords, create this one-time demo account with the provided seed command after setting `MONGO_URI` in `Backend/.env`:

```bash
npm run seed:test-account
```

This script creates `test` / `test` only when the username does not already exist. Use it only for the course demonstration database. Do not reuse this password for a personal account.

## Personal Gemini API key

A student can enter a personal key in the **Gemini API Key** section on `quiz.html`. Get a key from [Google AI Studio](https://aistudio.google.com/apikey).

- The browser stores the personal key in `sessionStorage` for the current tab.
- The key is sent in the `x-gemini-api-key` header only to `/api/ai/` endpoints.
- The backend forwards it to Google in the `x-goog-api-key` header.
- The personal key takes priority over the optional server key in `GEMINI_API_KEY`.
- The key is not saved in the StudyTrack user document, quiz document, or server-side session.
- Logout clears browser `sessionStorage`; closing the tab also clears session storage.

`sessionStorage` is not an encrypted vault. Scripts running on the same origin can access it, so only enter a key on a StudyTrack deployment you trust. Use HTTPS for hosted deployments. Do not commit `.env` or a real API key to GitHub.

If the student does not enter a key and the server has no `GEMINI_API_KEY`, quiz generation returns `GEMINI_NOT_CONFIGURED` with a message asking for a key.

## AI API endpoints

All AI endpoints require a valid backend login session. Browser fetch requests include `credentials: "include"`.

### Generate a quiz

`POST /api/ai/quizzes/generate`

Example request:

```json
{
  "topic": "Database Systems",
  "studyMaterial": "A primary key uniquely identifies each record in a table. A foreign key references a key in another table. SELECT retrieves records from a table.",
  "questionCount": 5,
  "difficulty": "medium"
}
```

Validation:

- `topic`: 1–120 characters.
- `studyMaterial`: 20–15,000 characters.
- `questionCount`: `5`, `10`, or `15`.
- `difficulty`: `easy`, `medium`, or `hard`.

The response contains a quiz ID, title, topic, difficulty, question IDs, question text, options, and topic labels. Correct answers and explanations are not sent to the browser before submission.

### Submit quiz answers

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

`selectedOption` is the zero-based option number. Submit exactly one answer for each quiz question. The backend checks quiz ownership, calculates the score, saves the attempt, and requests Gemini feedback. If the optional feedback generation fails, the calculated grade and deterministic recommendations are still returned.

The response contains the score, number correct, overall feedback, weak topics, recommendations, and answer review including explanations and the correct options.

## Database schema

### `users` collection

| Field | Type | Purpose |
|---|---|---|
| `username` | String | Required, unique, lowercase username |
| `email` | String | Required, unique, lowercase email |
| `passwordHash` | String | bcrypt hash; raw password is not stored |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

### `quizzes` collection

| Field | Type | Purpose |
|---|---|---|
| `userId` | ObjectId | Quiz owner; references `User` |
| `title` | String | AI-generated quiz title |
| `topic` | String | Student's selected subject/topic |
| `difficulty` | String | `easy`, `medium`, or `hard` |
| `questions` | Array | Question, four options, correct answer, explanation, and topic (stored server-side) |
| `attempts` | Array | Selected options, score, feedback, weak topics, and recommendations |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

The `sessions` collection is managed by `connect-mongo`.

## Run automated tests

From `Backend/`:

```bash
npm test
```

The tests cover quiz input validation, allowed question counts, answer validation, missing API-key handling, the exact Gemini REST structured-output request format, personal-key priority, retry handling, and malformed generated question data. The tests mock `fetch`; they do not make live Gemini calls or require MongoDB credentials.

## Deployment notes

Deploy the Node.js backend and serve the `Frontend` directory from that same service. Configure the hosting platform's root directory as `Backend` (or use equivalent build/start commands).

- Install command: `npm install`
- Start command: `npm start`
- Set `MONGO_URI`, `SESSION_SECRET`, `DB_NAME`, and `NODE_ENV=production` in the host's environment settings.
- Optionally set `GEMINI_API_KEY` if you want a server-wide fallback key. Students may instead provide their own keys on the AI Quizzes page.
- The app uses secure session cookies in production and assumes HTTPS is terminated by the hosting platform's reverse proxy.
- Do not deploy with the known course demo password on a public site unless it is needed for grading; remove or disable that account after the course demonstration.
