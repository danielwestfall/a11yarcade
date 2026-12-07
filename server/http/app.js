// Express application: security middleware, REST routes, SPA hosting and JSON error handling
import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { corsOptionsDelegate } from '../config.js';
import { registerRoutes } from './routes.js';



const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.join(__dirname, '..', '..', 'client', 'dist');

function jsonErrorHandler(err, req, res, next) {
  if (!err) return next();
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: 'Malformed JSON payload.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Payload too large.' });
  }
  if (err.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ success: false, error: 'Origin not allowed.' });
  }
  console.error('Unhandled Express error:', err);
  return res.status(500).json({ success: false, error: 'Internal server error.' });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Only trust reverse-proxy X-Forwarded-For headers when explicitly configured via TRUST_PROXY_HOPS > 0
  app.set('trust proxy', Math.max(0, parseInt(process.env.TRUST_PROXY_HOPS || '0', 10) || 0));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(cors(corsOptionsDelegate));
  app.use(express.json({ limit: '100kb' }));

  registerRoutes(app);

  // Explicit JSON 404 for unknown /api/* endpoints (never the SPA shell)
  app.use('/api', (req, res) => {
    res.status(404).json({ success: false, error: 'API endpoint not found.' });
  });

  // Serve the built client in production
  if (fs.existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  }

  // Registered last so it also catches errors thrown inside route handlers
  app.use(jsonErrorHandler);
  return app;
}
