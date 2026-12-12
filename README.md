# MindVault

MindVault is a web-based study application. Students can create an account, upload study notes, generate Gemini flashcards and quizzes grounded in their notes and web research, submit answers for automatic grading, and receive feedback and study recommendations.

The project is split into two main parts:

- **Frontend:** HTML, CSS, and browser JavaScript that provide the pages and interactive study experience.
- **Backend:** Node.js and Express routes that handle accounts, sessions, MongoDB storage, quiz generation, grading, and Gemini API communication.

The Express backend serves the frontend files from the `Frontend` directory. During local development, open the application through `http://localhost:3000` so the browser and API use the same origin and session cookies work correctly.

---

## Features

- Account registration, login, and email-based password reset.
- Password hashing with `bcryptjs`.
- MongoDB-backed login sessions.
- Protected dashboard, flashcard, and AI quiz pages.
- Private PDF, TXT, and Markdown note uploads saved in MongoDB; text is extracted from text-based PDFs.
- Saved AI flashcard sets with reveal, previous, next, review progress, and cited web sources.
- AI-generated multiple-choice quizzes based on selected notes and sourced web research.
- Easy, medium, and hard quiz difficulty.
- Five, ten, or fifteen questions per quiz.
- Structured Gemini JSON responses and server-side validation.
- Correct answers and explanations remain on the server until the student submits the quiz.
- Automatic grading, answer review, AI-generated feedback, weak-topic identification, and recommendations.
- Quiz records and attempts stored in MongoDB and associated with the signed-in user.
- Option for students to provide their own Gemini API key on the AI Quizzes page.
- Optional server-wide Gemini API key as a fallback.
- Rate limits for signup, login, AI study set generation, and quiz submission.
- Automated tests for request and answer validation, Gemini prompts and response validation, API-key selection, retry behavior, password-reset token handling, and quiz history.

## Technology Stack

### Frontend

- HTML5
- CSS3
- JavaScript (browser)
- Fetch API for communicating with the backend
- Browser `sessionStorage` for the personal Gemini key and flashcard review progress

### Backend

- Node.js 20.19 or later
- Express 5
- MongoDB Atlas or another MongoDB deployment
- Mongoose
- `express-session` and `connect-mongo`
- `bcryptjs` for password hashing
- `express-rate-limit` for request rate limiting
- `multer` and `pdf-parse` for bounded note uploads and text extraction
- `helmet` for HTTP security headers
- `dotenv` for environment variables

### AI integration

- Google Gemini Developer API (Interactions and `generateContent` REST endpoints)
- Node.js built-in `fetch`; this project does **not** use the `@google/genai` npm SDK
- JSON response formatting and server-side validation

By default, MindVault searches Wikipedia's public API for relevant page extracts, then sends the student's notes and retrieved research to Gemini `generateContent` for schema-constrained JSON. This keeps free API keys from making a paid-only Google Search grounding request. Operators with a paid Gemini API project can opt into Google Search grounding by setting `GEMINI_GOOGLE_SEARCH_ENABLED=true`; MindVault falls back to Wikipedia if Google Search is unavailable. The user's notes and Gemini key are never sent to Wikipedia. Generated sources are saved with each study set and shown to the student. See [Google's current pricing](https://ai.google.dev/gemini-api/docs/pricing), [Google Search grounding](https://ai.google.dev/gemini-api/docs/google-search), and [MediaWiki search](https://www.mediawiki.org/wiki/API:Search).

---

# Frontend

The frontend is located in the `Frontend/` directory. It is a collection of static HTML pages that share one stylesheet and one JavaScript file.

## Frontend pages

| File | Purpose |
|---|---|
| `Frontend/index.html` | Public landing page describing MindVault and linking to sign-up and login. |
| `Frontend/signup.html` | Registration form for username, email, password, and password confirmation. |
| `Frontend/login.html` | Login form for existing users. |
| `Frontend/forgot-password.html` | Form to request a password-reset email. |
| `Frontend/reset-password.html` | Form to choose a new password from a valid reset link. |
| `Frontend/dashboard.html` | Signed-in student's dashboard with their username, saved-note count, quiz attempt count, average score, best score, and most recent recommendation. |
| `Frontend/flashcards.html` | Note upload, AI flashcard generation, saved sets, review progress, and web sources. |
| `Frontend/quiz.html` | Note upload, grounded quiz generation, answer submission, grading, feedback, and sources. |

## Frontend supporting files

| File | Purpose |
|---|---|
| `Frontend/script.js` | Shared browser logic. Handles flashcards, account and password-reset requests, session checks on protected pages, API requests, personal Gemini key storage, quiz generation, answer submission, result display, dashboard data, and logout. |
| `Frontend/style.css` | Shared styling for navigation, landing page, forms, dashboard, flashcards, AI quiz, answer review, API-key settings, and responsive layouts. |

## Frontend behavior and data notes

- The frontend sends backend requests with `credentials: "include"` so the browser sends and receives the Express session cookie.
- The dashboard, flashcard, and quiz pages call `/api/auth/me`. A user without a valid session is redirected to the login page.
- Uploaded notes and AI flashcard sets are stored in MongoDB and scoped to the signed-in user. Review progress is stored in the current browser tab.
- Dashboard quiz count, average score, best score, history, and most recent recommendation are loaded from MongoDB. The saved-note count comes from the signed-in user's notes.
- The personal Gemini key is stored in the current tab's `sessionStorage`. It is sent only with requests to `/api/ai/` in the `x-gemini-api-key` request header, and is not stored in a user record, quiz record, or server-side session.

---

# Backend

The backend is located in `Backend/`. It starts the Express application, connects to MongoDB, configures sessions, exposes authentication and AI endpoints, and serves the frontend files.

## Backend folder structure

```text
Backend/
├── models/
│   ├── User.js
│   └── Quiz.js
├── routes/
│   ├── auth.js
│   └── ai.js
├── scripts/
│   └── createTestAccount.js
├── services/
│   └── geminiService.js
├── tests/
│   └── aiValidation.test.js
├── utils/
│   └── aiValidation.js
├── .gitignore
├── package.json
├── package-lock.json
└── server.js
```

## Backend files and responsibilities

| File | Purpose |
|---|---|
| `Backend/server.js` | Loads environment variables, configures Express, Helmet, JSON/form parsing, session middleware, MongoDB session storage, API routes, health endpoint, static frontend serving, and error handling. It connects to MongoDB before starting the HTTP server. |
| `Backend/routes/auth.js` | Implements account creation, login, password reset, current-user lookup, and logout. It validates input, hashes passwords and reset tokens, regenerates the session ID on login, and rate-limits authentication requests. |
| `Backend/routes/ai.js` | Implements authenticated quiz and flashcard generation, saves each user's sets, grades quiz answers, and records feedback and attempts. |
| `Backend/routes/notes.js` | Lists, extracts, saves, and deletes the signed-in user's uploaded notes. |
| `Backend/models/User.js` | Defines user credentials, optional hashed password-reset tokens and expiry, and timestamps. |
| `Backend/models/Note.js` | Stores extracted note text and associates it with its owner. |
| `Backend/models/FlashcardSet.js` | Stores generated flashcards, difficulty, ownership, and web sources. |
| `Backend/models/Quiz.js` | Defines quiz documents, questions, server-side answer keys, explanations, topics, and quiz attempts. Each quiz is associated with its owning user. |
| `Backend/services/geminiService.js` | Searches current web sources through Gemini, generates schema-constrained quizzes and cards, and generates quiz feedback. |
| `Backend/utils/aiValidation.js` | Validates quiz and flashcard generation input and submitted answers before AI generation or grading. |
| `Backend/scripts/createTestAccount.js` | Creates the required course demo account or resets its password if the username already exists. |
| `Backend/tests/aiValidation.test.js` | Automated tests for validation and the Gemini request/response handling. Gemini network calls are mocked in these tests. |
| `Backend/tests/routes.test.js` | Route tests for password reset and quiz history using mocked database and email-provider calls. |
| `Backend/package.json` | Lists backend dependencies and the `start`, `dev`, `test`, and `seed:test-account` scripts. |

## How the frontend and backend work together

### Account registration and login

1. A student enters account information in `signup.html` or `login.html`.
2. `Frontend/script.js` sends the form data to the appropriate `/api/auth/` endpoint using `fetch`.
3. `Backend/routes/auth.js` validates the information and uses MongoDB to create or find the user.
4. Passwords are stored as bcrypt hashes, not plain text.
5. After successful login, Express creates a session and the browser receives the `studytrack.sid` session cookie.
6. Protected pages call `/api/auth/me` to verify the session.
7. Password reset links are single-use and expire after 30 minutes. Only the token hash is stored in MongoDB; email delivery uses the configured Resend sender.

### AI quiz generation

1. The student uploads notes or selects saved notes and enters a topic on `quiz.html`.
2. The backend checks note ownership, loads the selected note text, and combines it with optional extra notes.
3. `Backend/routes/ai.js` checks that the user is signed in and validates the request.
4. By default, the service searches public Wikipedia page extracts using only the topic. If the operator enables Gemini Search grounding, it tries Google Search first and falls back to Wikipedia when unavailable. Notes are not sent to Wikipedia.
5. The service sends notes and sourced research to Gemini for structured JSON generation, then validates the quiz.
6. The backend stores the quiz and citations in MongoDB with its owner, questions, answer key, explanations, and topic labels.
7. The backend returns the quiz questions, options, and citations. Correct answers and explanations stay private until submission.
8. `Frontend/script.js` renders the questions and source links for the student.

### AI flashcard generation

Flashcards follow the same note ownership and web research flow. Generated sets and citations are saved in MongoDB. Each user can list and reopen only their own sets; reviewed-card progress is kept in the browser tab.

### Quiz submission, grading, and feedback

1. The student selects an answer for each question and submits the quiz.
2. The frontend sends the quiz ID and selected option for each question to `POST /api/ai/quizzes/:quizId/submit`.
3. The backend verifies that the quiz belongs to the signed-in user and validates the submitted answers.
4. The backend compares the selected options with the answer key stored in MongoDB and calculates the score.
5. The backend sends the graded result and missed topics to Gemini for feedback and recommendations.
6. The attempt is saved in the quiz document. If the optional Gemini feedback call fails, the backend still returns the calculated score and fallback recommendations.
7. The frontend displays the score, answer review, explanations, weak topics, and recommendations.

---

# Project Setup and Running Locally

## Requirements

- Node.js 20.19 or later and npm.
- A MongoDB database, such as MongoDB Atlas.
- A Google Gemini API key entered on the AI Quizzes page or configured as a server-wide fallback.
- IntelliJ IDEA Ultimate (the project can also be opened in another editor that supports Node.js).

## 1. Open the project in IntelliJ IDEA Ultimate

1. Extract the project ZIP.
2. Open IntelliJ IDEA Ultimate.
3. Select **File → Open** and choose the main `MindVault` folder, not just `Backend` or `Frontend`.
4. Open the built-in Terminal with **View → Tool Windows → Terminal** or `Alt + F12`.
5. In the terminal, change to the backend directory:

   ```powershell
   cd Backend
   ```

## 2. Install backend dependencies

From the `Backend/` directory, run:

```bash
npm install
```

## 3. Create the backend environment file

Create a file named `.env` directly inside the `Backend/` directory. The `.env` file is local configuration and must not be committed to GitHub.

Add the following variables and replace the placeholders with your own values:

```env
MONGO_URI=mongodb+srv://<database_username>:<url_encoded_database_password>@<cluster-host>/?retryWrites=true&w=majority&authSource=admin
DB_NAME=studytrack
SESSION_SECRET=<random_secret_at_least_32_characters>
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.8-flash
GEMINI_GOOGLE_SEARCH_ENABLED=false
APP_URL=http://localhost:3000
EMAIL_PROVIDER=resend
RESEND_API_KEY=
PASSWORD_RESET_FROM=
PORT=3000
NODE_ENV=development
```

Environment variable reference:

| Variable | Required | Purpose |
|---|---|---|
| `MONGO_URI` | Yes | MongoDB connection string copied from the Atlas cluster's Connect → Drivers screen. Use the database user's credentials, not the Atlas website login. URL-encode special characters in the username or password. |
| `DB_NAME` | No | MongoDB database name. Defaults to `studytrack` to keep using the project's existing database. |
| `SESSION_SECRET` | Yes | Random secret used to sign Express sessions. Use at least 32 characters. |
| `GEMINI_API_KEY` | Recommended for deployment | Optional server-wide Gemini key. A student's personal key takes priority when supplied. |
| `GEMINI_MODEL` | No | Gemini model name. Defaults to `gemini-3.8-flash`. |
| `GEMINI_GOOGLE_SEARCH_ENABLED` | No | Defaults to `false`, using free public Wikipedia research. Set to `true` only when the Google project has Search grounding access; unavailable Search requests fall back to Wikipedia. |
| `APP_URL` | Required for password reset | Public origin used to create password-reset links, such as `https://mindvault.example.com`. Use the local URL shown above during development. |
| `EMAIL_PROVIDER` | For email delivery | Set to `resend` for HTTPS email delivery; defaults to `smtp` for legacy local settings. |
| `RESEND_API_KEY` | Required for Resend | API key for the Resend email service. The server uses it only to send reset emails. |
| `PASSWORD_RESET_FROM` | Required for Resend | Verified sender address/name accepted by Resend, for example `MindVault <no-reply@example.com>`. |
| `PORT` | No | Local server port. Defaults to `3000`. |
| `NODE_ENV` | No | Set to `production` when deployed. Use `development` locally. |

Generate a session secret in the IntelliJ terminal:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value into `SESSION_SECRET` in `Backend/.env`.

For MongoDB Atlas, create a **Database User** with read/write access to the database selected by `DB_NAME`. Allow your computer's IP for local development and the Render service's outbound IP ranges for deployment in Atlas Network Access. The Atlas database username and password are separate from the credentials used to sign into the Atlas website. If the password contains special characters, URL-encode them in `MONGO_URI`.

## 4. Run the tests

Still inside `Backend/`, run:

```bash
npm test
```

The automated tests cover validation and Gemini request/response behavior. The Gemini calls are mocked, so the tests do not verify a live Gemini API key or live MongoDB connection.

## 5. Start the application

From `Backend/`, run:

```bash
npm run dev
```

For a normal start without the Node watch mode, use:

```bash
npm start
```

The server connects to MongoDB before it starts listening. When startup succeeds, it prints a message showing the local URL.

## 6. Open the website

Open a browser and visit:

```text
http://localhost:3000/
```

Do not open `Frontend/index.html` directly from the file system. The Express server serves the frontend and handles the API requests and session cookies.

Check the backend health endpoint at:

```text
http://localhost:3000/api/health
```

A successful response reports that the backend is working and the database status is `Connected`.

## 7. Course demonstration account

The project includes a script for the course-required demonstration account:

- Username: `test`
- Password: `test`

After configuring `Backend/.env`, run this from `Backend/`:

```bash
npm run seed:test-account
```

The script creates the account if it does not exist. If the `test` username already exists, it resets that account's password to `test`. Use this weak password only in a development or course demonstration database. Do not expose this account on a public production deployment.

---

# Authentication API

All authentication routes are mounted at `/api/auth`.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/auth/signup` | Create a new user account. |
| `POST` | `/api/auth/login` | Verify the user's credentials and create a session. |
| `POST` | `/api/auth/forgot-password` | Send a single-use password-reset link when the email belongs to an account. |
| `POST` | `/api/auth/reset-password` | Set a new password using a valid reset token. |
| `GET` | `/api/auth/me` | Return the currently signed-in user. |
| `POST` | `/api/auth/logout` | Destroy the current session and clear the session cookie. |

Signup validation:

- Username: 3–30 characters, using letters, numbers, or underscores.
- Email: valid email format, up to 254 characters.
- Password: at least 8 characters and no more than 72 UTF-8 bytes (bcrypt input limit).

Signup, login, and password-reset attempts are rate-limited. Reset tokens are stored as hashes and expire after 30 minutes. Configure the password-reset environment variables above to enable email delivery; otherwise the reset request returns a configuration error.

# AI API

All AI endpoints require an authenticated session. Browser requests include `credentials: "include"` so the session cookie is sent.

## Manage uploaded notes

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/notes` | List the signed-in user's saved note titles. |
| `POST` | `/api/notes/upload` | Upload one PDF, TXT, or Markdown file as multipart field `note`. |
| `DELETE` | `/api/notes/:noteId` | Delete one of the signed-in user's notes. |

Note text is stored in MongoDB. Each AI request verifies ownership of selected notes before using their text.

## Generate a quiz

`POST /api/ai/quizzes/generate`

Example request body:

```json
{
  "topic": "Database Systems",
  "studyMaterial": "A primary key uniquely identifies each record in a table. A foreign key references a key in another table. SELECT retrieves records from a table.",
  "noteIds": [],
  "questionCount": 5,
  "difficulty": "medium"
}
```

Validation rules:

- `topic`: 1–120 characters.
- Select up to five `noteIds`, enter 20–15,000 characters of `studyMaterial`, or provide both.
- `questionCount`: `5`, `10`, or `15`.
- `difficulty`: `easy`, `medium`, or `hard`.

The response includes the quiz ID, title, topic, difficulty, question IDs, question text, answer options, topic labels, and web sources. Correct answers and explanations remain in the database until the student submits the quiz.

## Quiz history

- `GET /api/ai/quizzes/progress` returns the signed-in user's attempt count, average score, and most recent recommendations.
- `GET /api/ai/quizzes/history` returns up to 100 recent attempts and the best score across all attempts.

## Generate and retrieve flashcards

- `POST /api/ai/flashcards/generate` generates and saves a set from `topic`, `noteIds` and/or supplemental `studyMaterial`, `cardCount` (`5`, `10`, or `15`), and `difficulty` (`easy`, `medium`, or `hard`).
- `GET /api/ai/flashcards` lists the signed-in user's sets.
- `GET /api/ai/flashcards/:setId` returns one of the signed-in user's saved sets, including web sources.

Both flashcards and quizzes use public Wikipedia search by default and retain its citations. Gemini Google Search grounding is an optional paid-project setting.

## Submit quiz answers

`POST /api/ai/quizzes/:quizId/submit`

Example request body:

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

`selectedOption` is the zero-based index of the chosen answer. The submission must include one valid answer for each question. The backend checks quiz ownership, grades the answers, stores the attempt, and requests Gemini feedback. If Gemini feedback is unavailable, the calculated grade and fallback recommendations are still returned.

## Health check

`GET /api/health` returns HTTP 200 when MongoDB is connected and HTTP 503 when it is disconnected, along with the connection state.

---

# Gemini API Key Configuration

Students can enter a personal Gemini API key in the **Gemini API Key** section of `Frontend/quiz.html` or `Frontend/flashcards.html`. A key can be created in [Google AI Studio](https://aistudio.google.com/apikey).

- The frontend stores the personal key in the current tab's `sessionStorage`.
- The frontend sends it in the `x-gemini-api-key` header only to `/api/ai/` requests.
- The backend forwards it to Google in the `x-goog-api-key` header.
- A personal key takes priority over the optional server key in `GEMINI_API_KEY`.
- A personal key is not saved in the MindVault user document, quiz document, or Express session.
- Logout clears browser `sessionStorage`; closing the tab also clears its session storage.

`sessionStorage` is not an encrypted password vault. Scripts running on the same website origin can access it. Only enter a key on a MindVault deployment you trust, and use HTTPS when hosting the application. Never commit a real API key or `.env` file to GitHub.

If no personal key is entered and `GEMINI_API_KEY` is blank, the AI service returns an error explaining that a Gemini API key is required.

---

# MongoDB Data Model

The application uses the MongoDB database named by `DB_NAME` (default: `studytrack`). Mongoose manages users, notes, flashcard sets, and quizzes. `connect-mongo` stores Express sessions in the `sessions` collection.

## `users` collection

| Field | Type | Purpose |
|---|---|---|
| `username` | String | Required, unique, lowercase username. |
| `email` | String | Required, unique, lowercase email address. |
| `passwordHash` | String | bcrypt password hash. The raw password is not stored. |
| `passwordResetTokenHash`, `passwordResetExpiresAt` | String, Date | Optional one-time password-reset token hash and expiry. The raw token is emailed and never stored. |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps. |

## `quizzes` collection

| Field | Type | Purpose |
|---|---|---|
| `userId` | ObjectId | User who owns the quiz; references the `User` model. |
| `title` | String | AI-generated quiz title. |
| `topic` | String | Student's selected topic. |
| `difficulty` | String | `easy`, `medium`, or `hard`. |
| `questions` | Array | Question text, four options, correct answer index, explanation, and topic. These answer-key fields are stored server-side. |
| `attempts` | Array | Submitted options, score, feedback, weak topics, recommendations, and submission date. |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps. |

## `notes` and `flashcardsets` collections

Notes store extracted text, original filename, and owner ID. Flashcard sets store the owner's generated cards, difficulty, creation time, and web citations. The API checks the signed-in user's ID for note selection, note deletion, and flashcard retrieval.

## `sessions` collection

Managed by `connect-mongo`. Stores Express session data used to keep users signed in. The personal Gemini key is not stored in this collection.

---

# Deployment Notes

The current server serves the frontend and backend from the same origin. Create a Render **Web Service** from the GitHub repository with these settings:

| Setting | Value |
|---|---|
| Root Directory | Repository root (leave blank) |
| Build Command | `cd Backend && npm install` |
| Start Command | `cd Backend && npm start` |
| Health Check Path | `/api/health` |

Add these environment variables in Render's service settings: `MONGO_URI`, `DB_NAME=studytrack`, `SESSION_SECRET` (at least 32 random characters), `NODE_ENV=production`, `APP_URL` (the deployed HTTPS origin), `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and `PASSWORD_RESET_FROM` (a sender verified with Resend). Set `GEMINI_API_KEY` to enable server-wide Gemini access. `PORT` is supplied by Render. `GEMINI_MODEL` is optional and defaults to `gemini-3.8-flash`. `GEMINI_GOOGLE_SEARCH_ENABLED` defaults to `false`; set it to `true` only for a Google API project with Search grounding access.

Keep the `Frontend/` directory beside `Backend/` in the repository: Render must include both directories because Express serves `../Frontend` at runtime. In MongoDB Atlas Network Access, allow the outbound IP ranges shown for the Render service. Render's Git integration can deploy pushes to the connected branch. See [Render's Node/Express deployment guide](https://render.com/docs/deploy-node-express-app), [monorepo guide](https://render.com/docs/monorepo-support), [Atlas connection guide](https://render.com/docs/connect-to-mongodb-atlas), and [outbound IP guide](https://render.com/docs/outbound-ip-addresses).

Configure the hosting environment with:

- `MONGO_URI`
- `DB_NAME=studytrack` (retain this value to use the existing database)
- `SESSION_SECRET`
- `NODE_ENV=production`
- `GEMINI_API_KEY` (recommended server key for Google Search grounding)
- Optionally `GEMINI_MODEL`
- `APP_URL`, `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and `PASSWORD_RESET_FROM` to enable password-reset emails

For Render Free, use the HTTPS Resend API; standard SMTP ports are blocked. Resend requires a verified sending domain to send to other users. For local or paid-host SMTP use `EMAIL_PROVIDER=smtp` (the default), `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `APP_URL`. `APP_BASE_URL` is a legacy fallback when `APP_URL` is not set. Do not set conflicting URL values.

The commands above run from the repository root. If you open a shell in `Backend/` instead, use `npm install` and `npm start` there.

In production, the server sets secure session cookies and trusts one reverse proxy because hosting platforms commonly terminate HTTPS at the proxy. Use HTTPS for the deployed site. Do not deploy the `test` / `test` demonstration account to a public application unless the course requires it, and remove or disable it after grading.

---

## Notes and Current Scope

- Uploaded notes are limited to PDF, TXT, and Markdown files up to 4 MB; each extracted note is limited to 120,000 characters. Scanned image PDFs need OCR before upload.
- Free users get Wikipedia web research by default and need only one Gemini model-generation request for each set. Optional Google Search grounding requires a paid Gemini API project and falls back to Wikipedia when unavailable.
- The app does not yet generate a multi-week study roadmap.
- The dashboard loads persisted quiz attempts and uploaded-note counts for the signed-in user.
- Automated tests do not replace testing with a real MongoDB Atlas connection and a valid Gemini API key.

### Account recovery and optional email login verification

- Signed-in users should visit **Dashboard → Account Security**, re-enter their password, generate eight backup codes and store them privately. Only hashes are saved in MongoDB. Generating new codes replaces the old set. Each code is single-use for either recovery or login verification.
- **Forgot Password** now sends a six-digit email recovery code instead of a URL. Codes expire in ten minutes, allow five attempts, and requests are throttled. Existing reset links are still supported until expiry. Users with saved backup codes can instead choose **Use a saved backup code** and reset their password without email. Existing locked-out users with neither working email nor saved codes need an identity-verified support process; do not bypass authentication.
- The login verification feature is opt-in at the server: `EMAIL_LOGIN_VERIFICATION=false` (default). Enable `true` only after delivery is confirmed and users have saved backup codes. It requires a valid password and an email code or a backup code; no authenticated session is created before verification. Email verification is not phishing-resistant MFA. Use a dedicated authenticator/passkeys for stronger assurance.
- Email codes reuse `EMAIL_PROVIDER`, including Resend HTTPS or SMTP where permitted. Codes remove dependency on email links, not on delivery. Preserve the existing `SESSION_SECRET`; changing it invalidates pending email codes.
- Resetting a password invalidates older authenticated sessions and outstanding reset/login challenges. No migration script is needed for the new optional User fields.
