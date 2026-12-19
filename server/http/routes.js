// REST API routes
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { bossRaidsBank, boundaryCardsBank, policyFlawsBank, questionBank, taxonomyData } from '../banks.js';
import { checkAuthRateLimit, checkPinGuessBudget, getClientIp, stripAnswerKeys } from '../lib/security.js';
import { gameStorage } from '../storage.js';
import { rooms } from '../rooms.js';
import { shuffleFisherYates } from '../lib/sanitize.js';
import { filterQuestionPool } from '../roomFactory.js';
import { registerBlasterRoutes } from './blasterRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FEEDBACK_LOG_PATH = path.join(__dirname, '..', '..', 'data', 'feedback_log.json');
const MAX_FEEDBACK_ENTRIES = 500;
const ALLOWED_FEEDBACK_TYPES = new Set(['BUG', 'A11Y', 'IDEA', 'CONTENT']);

function readFeedbackLog() {
  try {
    if (!fs.existsSync(FEEDBACK_LOG_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(FEEDBACK_LOG_PATH, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFeedbackLog(entries) {
  const dir = path.dirname(FEEDBACK_LOG_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(FEEDBACK_LOG_PATH, JSON.stringify(entries.slice(0, MAX_FEEDBACK_ENTRIES), null, 2), 'utf-8');
}


export function registerRoutes(app) {
  registerBlasterRoutes(app);
  // REST Endpoints
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      activeRooms: rooms.size,
      questionCounts: {
        total: questionBank.length,
        cpacc: questionBank.filter((q) => q.certification === 'CPACC').length,
        was: questionBank.filter((q) => q.certification === 'WAS').length,
        ads: questionBank.filter((q) => q.certification === 'ADS').length
      }
    });
  });

  app.get('/api/flaws', (req, res) => {
    res.json(stripAnswerKeys(policyFlawsBank));
  });

  app.get('/api/boundary-cards', (req, res) => {
    res.json(stripAnswerKeys(boundaryCardsBank));
  });

  app.get('/api/boss-raids', (req, res) => {
    res.json(
      bossRaidsBank.map((b) => ({
        id: b.id,
        certification: b.certification || 'CPACC',
        name: b.name,
        title: b.title,
        avatar: b.avatar,
        description: b.description
      }))
    );
  });

  // Taxonomy Endpoint (with real-time section question counts & health indicators)
  app.get('/api/taxonomy', (req, res) => {
    const { track } = req.query;
    const targetTrack = (track || 'all').toLowerCase();

    const counts = {};
    questionBank.forEach(q => {
      if (q.section_id) {
        counts[q.section_id] = (counts[q.section_id] || 0) + 1;
      }
    });

    if (!taxonomyData || !Array.isArray(taxonomyData.certifications)) {
      return res.json({ certifications: [] });
    }

    const enrichedCerts = taxonomyData.certifications
      .filter(c => targetTrack === 'all' || c.id.toLowerCase() === targetTrack)
      .map(c => ({
        ...c,
        domains: (c.domains || []).map(d => ({
          ...d,
          sections: (d.sections || []).map(s => {
            const count = counts[s.id] || 0;
            let status = 'healthy';
            if (count < 5) status = 'critical';
            else if (count < 10) status = 'low';
            return {
              ...s,
              count,
              status,
              warning: count < 5 ? `Critical (< 5): only ${count} items` : count < 10 ? `Low (< 10): ${count} items` : null
            };
          })
        }))
      }));

    res.json({ certifications: enrichedCerts });
  });

  // Section Audit Endpoint (Reports sections with low or critical counts)
  app.get('/api/sections/audit', (req, res) => {
    const counts = {};
    questionBank.forEach(q => {
      if (q.section_id) counts[q.section_id] = (counts[q.section_id] || 0) + 1;
    });

    const critical = [];
    const low = [];
    const healthy = [];

    if (taxonomyData && Array.isArray(taxonomyData.certifications)) {
      taxonomyData.certifications.forEach(c => {
        (c.domains || []).forEach(d => {
          (d.sections || []).forEach(s => {
            const count = counts[s.id] || 0;
            const entry = {
              id: s.id,
              label: s.label,
              certification: c.id,
              domainId: d.id,
              count
            };
            if (count < 5) critical.push(entry);
            else if (count < 10) low.push(entry);
            else healthy.push(entry);
          });
        });
      });
    }

    res.json({
      totalSections: critical.length + low.length + healthy.length,
      critical,
      low,
      healthy,
      summary: `Found ${critical.length} critical section(s) (< 5 items) and ${low.length} low section(s) (< 10 items).`
    });
  });

  // Subjects / Tags Endpoint
  app.get('/api/subjects', (req, res) => {
    const { track } = req.query;
    const targetTrack = (track || 'all').toLowerCase();

    const subjectMap = {};
    questionBank.forEach(q => {
      if (targetTrack !== 'all' && q.certification?.toLowerCase() !== targetTrack) return;
      const tags = Array.isArray(q.tags) && q.tags.length > 0 ? q.tags : [q.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')];
      tags.forEach(t => {
        const clean = t.toLowerCase().trim();
        if (!clean) return;
        subjectMap[clean] = (subjectMap[clean] || 0) + 1;
      });
    });

    const subjects = Object.entries(subjectMap)
      .filter(([, count]) => count >= 4)
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => ({
        id,
        label: id.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
        count
      }));

    res.json(subjects);
  });

  app.get('/api/questions', (req, res) => {
    const { domain, difficulty, limit, track, cert, sections, section, subjects, subject } = req.query;
    const certTrack = (track || cert || 'all').toLowerCase();

    let filtered = filterQuestionPool({
      certTrack,
      domain,
      difficulty,
      sections: sections || section,
      subjects: subjects || subject
    });

    if (limit) {
      const lim = Math.min(200, Math.max(1, parseInt(limit, 10) || 10));
      filtered = shuffleFisherYates(filtered).slice(0, lim);
    }
    res.json(stripAnswerKeys(filtered));
  });

  app.get('/api/domains', (req, res) => {
    const track = (req.query.track || req.query.cert || 'all').toLowerCase();
    if (track === 'was') {
      res.json([
        { id: 'all', name: 'All WAS Domains (Web Accessibility Specialist)' },
        { id: 1, name: 'Domain 1: Creating Accessible Web Solutions (WCAG/ARIA/HTML)' },
        { id: 2, name: 'Domain 2: Identifying Accessibility Issues & Auditing' },
        { id: 3, name: 'Domain 3: Offering Remediation & Accessibility Strategies' }
      ]);
    } else if (track === 'cpacc') {
      res.json([
        { id: 'all', name: 'All CPACC Domains (Core Competencies)' },
        { id: 1, name: 'Domain 1: Disabilities, Challenges & Assistive Tech' },
        { id: 2, name: 'Domain 2: Accessibility & Universal Design (WCAG)' },
        { id: 3, name: 'Domain 3: Standards, Laws & Management Strategies' }
      ]);
    } else if (track === 'ads') {
      res.json([
        { id: 'all', name: 'All ADS Domains (Accessible Document Specialist)' },
        { id: 1, name: 'Domain 1: Creating Electronic Documents (25%)' },
        { id: 2, name: 'Domain 2: Remediating Electronic Documents (25%)' },
        { id: 3, name: 'Domain 3: Auditing & Testing Document Accessibility (25%)' },
        { id: 4, name: 'Domain 4: Document Accessibility Planning & Training (15%)' },
        { id: 5, name: 'Domain 5: Policy Promotion, Advocacy & Advising (10%)' }
      ]);
    } else {
      res.json([
        { id: 'all', name: 'All Domains (IAAP CPACC · WAS · ADS Suite)' },
        { id: 'cpacc:1', name: 'CPACC Domain 1: Disabilities, Challenges & Assistive Tech' },
        { id: 'cpacc:2', name: 'CPACC Domain 2: Accessibility & Universal Design (WCAG)' },
        { id: 'cpacc:3', name: 'CPACC Domain 3: Standards, Laws & Management Strategies' },
        { id: 'was:1', name: 'WAS Domain 1: Creating Accessible Web Solutions (WCAG/ARIA/HTML)' },
        { id: 'was:2', name: 'WAS Domain 2: Identifying Accessibility Issues & Auditing' },
        { id: 'was:3', name: 'WAS Domain 3: Offering Remediation & Accessibility Strategies' },
        { id: 'ads:1', name: 'ADS Domain 1: Creating Electronic Documents (25%)' },
        { id: 'ads:2', name: 'ADS Domain 2: Remediating Electronic Documents (25%)' },
        { id: 'ads:3', name: 'ADS Domain 3: Auditing & Testing Document Accessibility (25%)' },
        { id: 'ads:4', name: 'ADS Domain 4: Document Accessibility Planning & Training (15%)' },
        { id: 'ads:5', name: 'ADS Domain 5: Policy Promotion, Advocacy & Advising (10%)' }
      ]);
    }
  });

  // Leaderboard & Study Endpoints
  app.get('/api/leaderboard/weekly', (req, res) => {
    const leaderboard = gameStorage.getWeeklyLeaderboard();
    res.json({ leaderboard });
  });

  app.get('/api/leaderboard/all-time', (req, res) => {
    const leaderboard = gameStorage.getAllTimeLeaderboard();
    res.json({ leaderboard });
  });

  app.get('/api/study/missed', (req, res) => {
    const nickname = String(req.query.nickname || '').trim();
    // No cross-player dump: the cohort view ('all') leaked every player's misses without auth
    if (!nickname || nickname.toLowerCase() === 'all') return res.json({ missed: [] });
    const missed = gameStorage.getMissedQuestions(nickname);
    res.json({ missed });
  });

  // 4-digit PIN Authentication & Profiles (unified IP + nickname rate-limit budget)
  app.post('/api/user/auth', (req, res) => {
    const { nickname, pin, avatar } = req.body && typeof req.body === 'object' ? req.body : {};
    if (typeof nickname !== 'string' || (pin !== undefined && typeof pin !== 'string' && typeof pin !== 'number')) {
      return res.status(400).json({ success: false, error: 'Please choose a valid nickname.' });
    }
    const rateKey = `pin-ip:${getClientIp(req)}`;
    if (!checkAuthRateLimit(rateKey, 60, 5 * 60 * 1000) || !checkPinGuessBudget(nickname)) {
      return res.status(429).json({ success: false, error: 'Too many passcode attempts. Please wait a few minutes.' });
    }
    const result = gameStorage.registerOrVerifyUser({ nickname, pin: pin !== undefined ? String(pin) : '', avatar });
    if (!result.success) {
      return res.status(400).json(result);
    }
    res.json(result);
  });

  app.post('/api/user/profile', (req, res) => {
    const { nickname, pin } = req.body && typeof req.body === 'object' ? req.body : {};
    if (typeof nickname !== 'string' || (pin !== undefined && typeof pin !== 'string' && typeof pin !== 'number')) {
      return res.status(400).json({ success: false, error: 'Please provide a valid nickname and 4-digit PIN.' });
    }
    const rateKey = `pin-ip:${getClientIp(req)}`;
    if (!checkAuthRateLimit(rateKey, 60, 5 * 60 * 1000) || !checkPinGuessBudget(nickname)) {
      return res.status(429).json({ success: false, error: 'Too many profile lookup attempts. Please wait.' });
    }
    const profile = gameStorage.getUserProfile(nickname, pin);
    if (!profile) {
      return res.status(404).json({ success: false, error: 'User profile not found or PIN incorrect.' });
    }
    res.json({ success: true, profile });
  });

  // Bug Report & User Feedback Log Endpoints
  app.get('/api/feedback', (req, res) => {
    const reports = readFeedbackLog();
    res.json({ count: reports.length, reports });
  });

  app.post('/api/feedback', async (req, res) => {
    const rateKey = `feedback-ip:${getClientIp(req)}`;
    if (!checkAuthRateLimit(rateKey, 15, 15 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many feedback submissions. Please wait a few minutes.' });
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const category = ALLOWED_FEEDBACK_TYPES.has(String(body.category || '').toUpperCase())
      ? String(body.category).toUpperCase()
      : 'BUG';
    const message = String(body.message || '').trim().slice(0, 2000);
    if (message.length < 4) {
      return res.status(400).json({ success: false, error: 'Please describe the issue or feedback (at least 4 characters).' });
    }
    const reporter = String(body.reporter || '').trim().slice(0, 80) || 'Anonymous';
    const context = body.context && typeof body.context === 'object'
      ? {
          tab: String(body.context.tab || '').slice(0, 60),
          subMode: String(body.context.subMode || '').slice(0, 60),
          theme: String(body.context.theme || '').slice(0, 30),
          skin: String(body.context.skin || '').slice(0, 30),
          fontScale: Number(body.context.fontScale) || 100,
          viewport: String(body.context.viewport || '').slice(0, 40),
          url: String(body.context.url || '').slice(0, 240)
        }
      : {};

    const entry = {
      id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      category,
      reporter,
      message,
      context
    };

    try {
      const existing = readFeedbackLog();
      existing.unshift(entry);
      writeFeedbackLog(existing);
    } catch (err) {
      console.error('Failed to persist feedback report:', err);
    }

    // Optional webhook forwarding (Discord / Slack / Teams) if FEEDBACK_WEBHOOK_URL is set
    const webhookUrl = process.env.FEEDBACK_WEBHOOK_URL;
    if (webhookUrl && /^https:\/\//i.test(webhookUrl)) {
      try {
        const text = `[${entry.category}] from ${entry.reporter}: ${entry.message}\nContext: ${entry.context.tab || 'N/A'} | ${entry.context.theme || ''}/${entry.context.skin || ''} | ${entry.context.fontScale || 100}% | ${entry.context.viewport || ''}`;
        await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: text, text })
        });
      } catch (err) {
        console.warn('Feedback webhook forward failed:', err.message);
      }
    }

    console.log(`📝 [FEEDBACK:${entry.category}] (${entry.reporter}): ${entry.message}`);
    res.status(201).json({ success: true, report: entry });
  });
}
