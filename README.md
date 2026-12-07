# StudyTrack AI

StudyTrack AI is a web-based study application. Students can create an account, review a sample set of database flashcards, generate multiple-choice practice quizzes from their own study notes with Google Gemini, submit answers for automatic grading, and receive feedback and study recommendations.

The project is split into two main parts:

- **Frontend:** HTML, CSS, and browser JavaScript that provide the pages and interactive study experience.
- **Backend:** Node.js and Express routes that handle accounts, sessions, MongoDB storage, quiz generation, grading, and Gemini API communication.

The Express backend serves the frontend files from the `Frontend` directory. During local development, open the application through `http://localhost:3000` so the browser and API use the same origin and session cookies work correctly.

---

## Features

- Account registration and login.
- Password hashing with `bcryptjs`.
- MongoDB-backed login sessions.
- Protected dashboard, flashcard, and AI quiz pages.
- A sample database flashcard set with reveal, previous, next, and review progress controls.
- AI-generated multiple-choice quizzes based on student-provided study material.
- Easy, medium, and hard quiz difficulty.
- Five, ten, or fifteen questions per quiz.
- Structured Gemini JSON responses and server-side validation.
- Correct answers and explanations remain on the server until the student submits the quiz.
- Automatic grading, answer review, AI-generated feedback, weak-topic identification, and recommendations.
- Quiz records and attempts stored in MongoDB and associated with the signed-in user.
- Option for students to provide their own Gemini API key on the AI Quizzes page.
- Optional server-wide Gemini API key as a fallback.
- Rate limits for signup, login, quiz generation, and quiz submission.
- Automated tests for request validation, answer validation, Gemini request formatting, API-key selection, retry behavior, and generated response validation.

## Technology Stack

### Frontend

- HTML5
- CSS3
- JavaScript (browser)
- Fetch API for communicating with the backend
- Browser `sessionStorage` for the personal Gemini key and temporary dashboard summary values

### Backend

- Node.js 20.19 or later
- Express 5
- MongoDB Atlas or another MongoDB deployment
- Mongoose
- `express-session` and `connect-mongo`
- `bcryptjs` for password hashing
- `express-rate-limit` for request rate limiting
- `helmet` for HTTP security headers
- `dotenv` for environment variables

### AI integration

- Google Gemini Developer API (`generateContent` REST endpoint)
- Node.js built-in `fetch`; this project does **not** use the `@google/genai` npm SDK
- JSON response formatting and server-side validation

The Gemini service sends requests to Google's `generateContent` REST endpoint. It requests JSON using `generationConfig.responseMimeType` and `generationConfig.responseJsonSchema`, parses the returned JSON, and validates the result before it is stored or used. Temporary network/provider failures receive a bounded retry. The configured model defaults to `gemini-3.8-flash` and can be changed with `GEMINI_MODEL`.

---

# Frontend

The frontend is located in the `Frontend/` directory. It is a collection of static HTML pages that share one stylesheet and one JavaScript file.

## Frontend pages

| File | Purpose |
|---|---|
| `Frontend/index.html` | Public landing page describing StudyTrack AI and linking to sign-up and login. |
| `Frontend/signup.html` | Registration form for username, email, password, and password confirmation. |
| `Frontend/login.html` | Login form for existing users. |
| `Frontend/dashboard.html` | Signed-in student's dashboard with their username, study-set summary, quiz count, average score, and the most recent recommendation available in the current browser tab. |
| `Frontend/flashcards.html` | Flashcard page with a sample database study set. Students can reveal answers, move between cards, and see how many cards they reviewed during the current page session. |
| `Frontend/quiz.html` | AI quiz page. Students enter a topic and notes, choose question count and difficulty, optionally save a personal Gemini key, generate a quiz, submit answers, and review results. |

## Frontend supporting files

| File | Purpose |
|---|---|
| `Frontend/script.js` | Shared browser logic. Handles flashcards, signup and login requests, session checks on protected pages, API requests, personal Gemini key storage, quiz generation, answer submission, result display, dashboard summary values, and logout. |
| `Frontend/style.css` | Shared styling for navigation, landing page, forms, dashboard, flashcards, AI quiz, answer review, API-key settings, and responsive layouts. |

## Frontend behavior and data notes

- The frontend sends backend requests with `credentials: "include"` so the browser sends and receives the Express session cookie.
- The dashboard, flashcard, and quiz pages call `/api/auth/me`. A user without a valid session is redirected to the login page.
- The flashcard set is currently sample content written in `Frontend/script.js`. The six database flashcards and the reviewed-card progress are not stored in MongoDB.
- The dashboard currently shows one sample study set. Its quiz count, average score, and most recent AI recommendation are read from the current browser tab's `sessionStorage`; they are not yet retrieved from a persistent dashboard analytics endpoint. Quiz records and attempts themselves are saved in MongoDB by the backend.
- The personal Gemini key is stored in the current tab's `sessionStorage`. It is sent only with requests to `/api/ai/` in the `x-gemini-api-key` request header. It is not stored in the StudyTrack user record, quiz record, or server-side session.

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
| `Backend/routes/auth.js` | Implements account creation, login, current-user lookup, and logout. It validates input, hashes passwords, verifies password hashes, regenerates the session ID on login, and rate-limits signup and login attempts. |
| `Backend/routes/ai.js` | Implements authenticated quiz generation and submission endpoints. It validates requests, calls the Gemini service, saves generated quizzes, grades answers on the server, requests AI feedback, and saves attempts. |
| `Backend/models/User.js` | Defines the MongoDB user document: username, email, password hash, and timestamps. |
| `Backend/models/Quiz.js` | Defines quiz documents, questions, server-side answer keys, explanations, topics, and quiz attempts. Each quiz is associated with its owning user. |
| `Backend/services/geminiService.js` | Sends prompts to the Gemini REST API, selects a personal or server-configured API key, requests structured JSON, handles timeouts/retries/provider errors, parses the response, and validates generated questions and feedback. |
| `Backend/utils/aiValidation.js` | Validates quiz-generation input and submitted answers before they are used by the AI service or grading logic. |
| `Backend/scripts/createTestAccount.js` | Creates the required course demo account or resets its password if the username already exists. |
| `Backend/tests/aiValidation.test.js` | Automated tests for validation and the Gemini request/response handling. Gemini network calls are mocked in these tests. |
| `Backend/package.json` | Lists backend dependencies and the `start`, `dev`, `test`, and `seed:test-account` scripts. |

## How the frontend and backend work together

### Account registration and login

1. A student enters account information in `signup.html` or `login.html`.
2. `Frontend/script.js` sends the form data to the appropriate `/api/auth/` endpoint using `fetch`.
3. `Backend/routes/auth.js` validates the information and uses MongoDB to create or find the user.
4. Passwords are stored as bcrypt hashes, not plain text.
5. After successful login, Express creates a session and the browser receives the `studytrack.sid` session cookie.
6. Protected pages call `/api/auth/me` to verify the session.

### AI quiz generation

1. The student enters a topic and study notes on `quiz.html`.
2. The frontend sends the topic, notes, requested question count, and difficulty to `POST /api/ai/quizzes/generate`.
3. `Backend/routes/ai.js` checks that the user is signed in and validates the request.
4. `Backend/services/geminiService.js` sends the prompt to Gemini and requests structured JSON.
5. The service parses and validates the generated quiz.
6. The backend stores the quiz in MongoDB with its owner, questions, answer key, explanations, and topic labels.
7. The backend returns only the quiz questions and options needed by the browser. The correct answers and explanations are not exposed before submission.
8. `Frontend/script.js` renders the questions for the student.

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
3. Select **File → Open** and choose the main `StudyTrack-Ai` folder, not just `Backend` or `Frontend`.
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
PORT=3000
NODE_ENV=development
```

Environment variable reference:

| Variable | Required | Purpose |
|---|---|---|
| `MONGO_URI` | Yes | MongoDB connection string copied from the Atlas cluster's Connect → Drivers screen. Use the database user's credentials, not the Atlas website login. URL-encode special characters in the username or password. |
| `DB_NAME` | No | MongoDB database name. Defaults to `studytrack`. |
| `SESSION_SECRET` | Yes | Random secret used to sign Express sessions. Use at least 32 characters. |
| `GEMINI_API_KEY` | No | Optional server-wide Gemini key. A student's personal key takes priority when supplied. |
| `GEMINI_MODEL` | No | Gemini model name. Defaults to `gemini-3.8-flash`. |
| `PORT` | No | Local server port. Defaults to `3000`. |
| `NODE_ENV` | No | Set to `production` when deployed. Use `development` locally. |

Generate a session secret in the IntelliJ terminal:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value into `SESSION_SECRET` in `Backend/.env`.

For MongoDB Atlas, create a **Database User** with read/write access to the `studytrack` database and add your current IP address to the Atlas Network Access IP Access List. The Atlas database username and password are separate from the credentials used to sign into the Atlas website. If the password contains special characters, URL-encode them in `MONGO_URI`.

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
| `GET` | `/api/auth/me` | Return the currently signed-in user. |
| `POST` | `/api/auth/logout` | Destroy the current session and clear the session cookie. |

Signup validation:

- Username: 3–30 characters, using letters, numbers, or underscores.
- Email: valid email format, up to 254 characters.
- Password: at least 8 characters and no more than 72 UTF-8 bytes (bcrypt input limit).

Signup and login attempts are rate-limited.

# AI API

All AI endpoints require an authenticated session. Browser requests include `credentials: "include"` so the session cookie is sent.

## Generate a quiz

`POST /api/ai/quizzes/generate`

Example request body:

```json
{
  "topic": "Database Systems",
  "studyMaterial": "A primary key uniquely identifies each record in a table. A foreign key references a key in another table. SELECT retrieves records from a table.",
  "questionCount": 5,
  "difficulty": "medium"
}
```

Validation rules:

- `topic`: 1–120 characters.
- `studyMaterial`: 20–15,000 characters.
- `questionCount`: `5`, `10`, or `15`.
- `difficulty`: `easy`, `medium`, or `hard`.

The response includes the quiz ID, title, topic, difficulty, question IDs, question text, answer options, and topic labels. Correct answers and explanations remain in the database until the student submits the quiz.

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

`GET /api/health` returns a basic backend status and the Mongoose connection state.

---

# Gemini API Key Configuration

Students can enter a personal Gemini API key in the **Gemini API Key** section of `Frontend/quiz.html`. A key can be created in [Google AI Studio](https://aistudio.google.com/apikey).

- The frontend stores the personal key in the current tab's `sessionStorage`.
- The frontend sends it in the `x-gemini-api-key` header only to `/api/ai/` requests.
- The backend forwards it to Google in the `x-goog-api-key` header.
- A personal key takes priority over the optional server key in `GEMINI_API_KEY`.
- A personal key is not saved in the StudyTrack user document, quiz document, or Express session.
- Logout clears browser `sessionStorage`; closing the tab also clears its session storage.

`sessionStorage` is not an encrypted password vault. Scripts running on the same website origin can access it. Only enter a key on a StudyTrack deployment you trust, and use HTTPS when hosting the application. Never commit a real API key or `.env` file to GitHub.

If no personal key is entered and `GEMINI_API_KEY` is blank, the AI service returns an error explaining that a Gemini API key is required.

---

# MongoDB Data Model

The application uses the MongoDB database named by `DB_NAME` (default: `studytrack`). Mongoose manages the user and quiz documents. `connect-mongo` stores Express sessions in the `sessions` collection.

## `users` collection

| Field | Type | Purpose |
|---|---|---|
| `username` | String | Required, unique, lowercase username. |
| `email` | String | Required, unique, lowercase email address. |
| `passwordHash` | String | bcrypt password hash. The raw password is not stored. |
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

## `sessions` collection

Managed by `connect-mongo`. Stores Express session data used to keep users signed in. The personal Gemini key is not stored in this collection.

---

# Deployment Notes

The current server is designed to serve the frontend and backend from the same origin. Deploy the Node.js backend and keep the `Frontend/` directory in the expected relative location so `express.static` can serve it.

Configure the hosting environment with:

- `MONGO_URI`
- `DB_NAME`
- `SESSION_SECRET`
- `NODE_ENV=production`
- `PORT` if required by the host
- Optionally `GEMINI_API_KEY` as a shared fallback
- Optionally `GEMINI_MODEL`

Typical commands, run from `Backend/`:

- Install command: `npm install`
- Start command: `npm start`

In production, the server sets secure session cookies and trusts one reverse proxy because hosting platforms commonly terminate HTTPS at the proxy. Use HTTPS for the deployed site. Do not deploy the `test` / `test` demonstration account to a public application unless the course requires it, and remove or disable it after grading.

---

## Notes and Current Scope

- The flashcard page currently contains a small sample database flashcard set; it is not a full flashcard authoring or database-backed study-set system.
- The AI quiz workflow is the primary Gemini feature in this version. It does not yet generate a complete multi-week study roadmap.
- Quiz records and attempts are stored in MongoDB. The dashboard's displayed quiz count, average score, and last recommendation are currently temporary browser-tab values rather than a persistent report queried from MongoDB.
- Automated tests do not replace testing with a real MongoDB Atlas connection and a valid Gemini API key.
