require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const session = require('express-session');
const connectMongo = require('connect-mongo');
const MongoStore = connectMongo.default || connectMongo;
const helmet = require('helmet');

const authRoutes = require('./routes/auth');
const User = require('./models/User');
const aiRoutes = require('./routes/ai');
const notesRoutes = require('./routes/notes');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';
let middlewareConfigured = false;

if (isProduction) {
    // Required when the deployment platform terminates HTTPS at a reverse proxy.
    app.set('trust proxy', 1);
}

app.disable('x-powered-by');
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            "upgrade-insecure-requests": isProduction ? [] : null
        }
    }
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '32kb' }));

// Authentication and AI responses contain user-specific information.
app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});

function configureApplication() {
    if (middlewareConfigured) return;

    // Sessions are stored in the already-connected MongoDB client.
    app.use(session({
        name: 'studytrack.sid',
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        store: MongoStore.create({
            mongoUrl: process.env.MONGO_URI,
            dbName: process.env.DB_NAME || 'studytrack',
            collectionName: 'sessions',
            touchAfter: 24 * 60 * 60
        }),
        cookie: {
            httpOnly: true,
            sameSite: 'lax',
            secure: isProduction,
            maxAge: 1000 * 60 * 60 * 24
        }
    }));

    // Password recovery invalidates all previously authenticated sessions.
    app.use('/api', async (req, res, next) => {
        if (!req.session?.userId) return next();
        try {
            const user = await User.findById(req.session.userId).select('authEpoch');
            if (!user || (user.authEpoch || null) !== (req.session.authEpoch || null)) {
                return req.session.destroy(() => {
                    res.clearCookie('studytrack.sid', { path: '/' });
                    res.status(401).json({ message: 'Your session expired. Please log in again.' });
                });
            }
            return next();
        } catch (error) { return next(error); }
    });

    // Session middleware must run before authentication and AI routes.
    app.use('/api/auth', authRoutes);
    app.use('/api/notes', (req, res, next) => {
        if (!req.session || !req.session.userId) {
            return res.status(401).json({ success: false, message: 'Please log in to manage your notes.' });
        }
        return next();
    }, notesRoutes);
    app.use('/api/ai', aiRoutes);

    app.get('/api/health', (_req, res) => {
        const databaseConnected = mongoose.connection.readyState === 1;
        return res.status(databaseConnected ? 200 : 503).json({
            message: databaseConnected
                ? 'MindVault backend is working.'
                : 'MindVault backend is running but MongoDB is disconnected.',
            database: databaseConnected ? 'Connected' : 'Disconnected'
        });
    });

    // Return consistent JSON errors for malformed or oversized API request bodies.
    app.use((error, req, res, next) => {
        if (req.path.startsWith('/api/') && error) {
            if (error.type === 'entity.too.large') {
                return res.status(413).json({ message: 'The request is too large.' });
            }
            if (error instanceof SyntaxError && Object.prototype.hasOwnProperty.call(error, 'body')) {
                return res.status(400).json({ message: 'Request body must contain valid JSON.' });
            }
        }
        return next(error);
    });

    app.use('/api', (_req, res) => {
        res.status(404).json({ message: 'API endpoint not found.' });
    });

    // Same-origin frontend deployment keeps browser session cookies simple.
    app.use(express.static(path.join(__dirname, '..', 'Frontend')));

    app.use((error, _req, res, _next) => {
        console.error('Unhandled server error:', error.name || 'UnknownError');
        res.status(500).send('An unexpected server error occurred.');
    });

    middlewareConfigured = true;
}

async function startServer() {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error('MONGO_URI is missing from Backend/.env.');
        }
        if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
            throw new Error('SESSION_SECRET must be set to a random value at least 32 characters long.');
        }

        await mongoose.connect(process.env.MONGO_URI, {
            dbName: process.env.DB_NAME || 'studytrack'
        });
        console.log('MongoDB connected successfully.');

        configureApplication();
        app.listen(PORT, () => {
            console.log(`MindVault running at http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error('Server startup failed:', error.message);
        process.exit(1);
    }
}

if (require.main === module) {
    startServer();
}

module.exports = { app, startServer };
