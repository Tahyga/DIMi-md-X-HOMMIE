'use strict';
const path = require('path');

// Where WhatsApp sessions (and per-group settings) are stored.
// On Render with a persistent disk: set SESSIONS_DIR=/var/data/sessions
module.exports = {
    SESSIONS_DIR: process.env.SESSIONS_DIR || path.join(process.cwd(), 'sessions'),
};
