require('dotenv').config();

// Import packages
const express = require('express');
const mongoose = require('mongoose');
const path = require('path');

// Packages for keeping students logged in
const session = require('express-session');
const MongoStore = require('connect-mongo').default;

// Import signup routes
const authRoutes = require('./routes/auth');
const aiRoutes = require('./routes/ai');

// Create Express application
const app = express();
if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
}

// Choose the port
const PORT = process.env.PORT || 3000;

// Read JSON information sent by frontend
app.use(express.json());

// Read information from HTML forms
app.use(express.urlencoded({ extended: false }));

// Student Login Session
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
        mongoUrl: process.env.MONGO_URI,
        dbName: process.env.DB_NAME || 'studytrack',
        collectionName: 'sessions',
    }),

    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 1000 * 60 * 60 * 24
    }
}));

// Connect authentication and AI routes. Session middleware must run first.
app.use('/api/auth', authRoutes);
app.use('/api/ai', aiRoutes);

// Test route to check server and database
app.get('/api/health', (req, res) => {
    res.json({
        message: "StudyTrack AI backend is working!",
        database: mongoose.connection.readyState === 1
            ? "Connected"
            : "Disconnected"
    });
});

// Serve the existing static frontend from the same origin as the API.
// This keeps browser session cookies available to authenticated AI routes.
app.use(express.static(path.join(__dirname, '..', 'Frontend')));

// Connect to MongoDB before starting Express
async function startServer() {

    try {
        // Check that .env contains MongoDB connection information
        if (!process.env.MONGO_URI) {
            throw new Error('MONGO_URI is missing from .env');
        }
        if (!process.env.SESSION_SECRET) {
            throw new Error('SESSION_SECRET is missing from .env');
        }

        // Connect to MongoDB Atlas
        await mongoose.connect(process.env.MONGO_URI, {
            dbName: process.env.DB_NAME || 'studytrack'
        });
        console.log('MongoDB connected successfully!');

        // Start the server ONLY ONCE
        app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
        });

    } catch (error) {
        // Print error if database connection fails
        console.error('Error connecting to MongoDB:', error.message);
        process.exit(1);
    }
}
// Start our application
startServer();