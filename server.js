require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');
const fetch = require('node-fetch');
const queue = require('./queue');

const app = express();
const PORT = process.env.PORT || 4000;
const JOKE_SERVICE_URL = process.env.JOKE_SERVICE_URL;
const TYPES_CACHE_FILE = process.env.TYPES_CACHE_FILE || '/app/cache/types.json';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Ensure cache directory exists
const cacheDir = path.dirname(TYPES_CACHE_FILE);
if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
}

// Load OpenAPI docs
const swaggerDoc = YAML.load(path.join(__dirname, 'openapi.yaml'));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDoc));

// --- Helper: read types from file cache ---
function readCache() {
    try {
        if (fs.existsSync(TYPES_CACHE_FILE)) {
            const data = fs.readFileSync(TYPES_CACHE_FILE, 'utf-8');
            return JSON.parse(data);
        }
    } catch (err) {
        console.error('Error reading cache:', err.message);
    }
    return [];
}

// --- Helper: write types to file cache ---
function writeCache(types) {
    try {
        fs.writeFileSync(TYPES_CACHE_FILE, JSON.stringify(types, null, 2));
        console.log('Types cache updated');
    } catch (err) {
        console.error('Error writing cache:', err.message);
    }
}

// GET /types - fetch from joke service, cache the result
// If joke service is down, fall back to cached file
app.get('/types', async (req, res) => {
    try {
        const response = await fetch(`${JOKE_SERVICE_URL}/types`, { timeout: 5000 });
        if (!response.ok) throw new Error('Joke service returned error');
        const types = await response.json();
        writeCache(types); // Refresh cache on every successful call
        res.json(types);
    } catch (err) {
        console.warn('Joke service unavailable, serving from cache:', err.message);
        const cached = readCache();
        if (cached.length > 0) {
            res.json(cached);
        } else {
            res.status(503).json({ error: 'Joke service unavailable and no cache available' });
        }
    }
});

// POST /submit - validate input and put joke on the RabbitMQ queue
app.post('/submit', async (req, res) => {
    const { setup, punchline, type } = req.body;

    if (!setup || !punchline || !type) {
        return res.status(400).json({ error: 'setup, punchline and type are all required' });
    }

    const message = { setup: setup.trim(), punchline: punchline.trim(), type: type.trim() };

    try {
        await queue.publish(message);
        res.status(201).json({ message: 'Joke submitted successfully and queued for processing' });
    } catch (err) {
        console.error('Failed to queue joke:', err.message);
        res.status(500).json({ error: 'Failed to submit joke — queue may be unavailable' });
    }
});

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'submit-service is up', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
    console.log(`Submit service running on port ${PORT}`);
});
