// Question / scenario bank loading and normalization (CPACC, WAS, ADS)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';


export const __filename = fileURLToPath(import.meta.url);

export const __dirname = path.dirname(__filename);

// Load Taxonomy early so normalizeQuestion can resolve domainName labels
const taxonomyPath = path.join(__dirname, '..', 'data', 'quiz-bank', 'taxonomy.json');

export let taxonomyData = null;

const domainLabelById = new Map();

const SECTION_TOPIC_BY_ID = new Map(); // 'ADS-D1-A' -> 'Write accessible inclusive content'

try {
  if (fs.existsSync(taxonomyPath)) {
    taxonomyData = JSON.parse(fs.readFileSync(taxonomyPath, 'utf8'));
    (taxonomyData?.certifications || []).forEach((cert) => {
      (cert.domains || []).forEach((dom) => {
        if (dom.id && dom.label) {
          domainLabelById.set(dom.id.toUpperCase(), dom.label);
        }
        (dom.sections || []).forEach((sec) => {
          if (sec.id && sec.label) SECTION_TOPIC_BY_ID.set(sec.id.toUpperCase(), sec.label.replace(/^[\d.]+\s+/, ''));
        });
      });
    });
  }
} catch (err) {
  console.error('Failed to load taxonomy.json:', err.message);
}

function pickValidCitationUrl(raw) {
  if (Array.isArray(raw?.source_refs)) {
    const valid = raw.source_refs.find((r) => typeof r?.url === 'string' && /^https?:\/\//i.test(r.url.trim()));
    if (valid) return valid.url.trim();
  }
  const fallback = raw?.citationUrl || raw?.url || null;
  return typeof fallback === 'string' && /^https?:\/\//i.test(fallback.trim()) ? fallback.trim() : null;
}

// Maps legacy question IDs to appropriate taxonomy section IDs
function mapLegacySection(q) {
  if (q.section_id) return q.section_id;
  if (!q.id) return 'UNKNOWN';

  if (q.id.startsWith('cpacc-d1')) {
    const num = parseInt(q.id.replace('cpacc-d1-', ''), 10);
    if (num <= 5) return 'CPACC-D1-A'; // Theoretical Models
    if (num <= 10) return 'CPACC-D1-B'; // Disability Categories & Barriers
    return 'CPACC-D1-C'; // Assistive Tech
  } else if (q.id.startsWith('cpacc-d2')) {
    const num = parseInt(q.id.replace('cpacc-d2-', ''), 10);
    if (num <= 5) return 'CPACC-D2-E'; // Principles of Universal Design
    if (num <= 10) return 'CPACC-D2-F'; // UDL
    return 'CPACC-D2-C'; // WCAG Principles
  } else if (q.id.startsWith('cpacc-d3')) {
    const num = parseInt(q.id.replace('cpacc-d3-', ''), 10);
    if (num <= 5) return 'CPACC-D3-D'; // Laws & Regulations
    return 'CPACC-D3-F'; // Integrating ICT Accessibility
  } else if (q.id.startsWith('cpacc-bonus')) {
    if (q.domain === 1) return 'CPACC-D1-B';
    if (q.domain === 3) return 'CPACC-D3-E';
    return 'CPACC-D2-C';
  } else if (q.id.startsWith('was-d1')) {
    return 'WAS-D1-B'; // Semantic HTML & Custom Controls
  } else if (q.id.startsWith('was-d2')) {
    return 'WAS-D2-B'; // Guidelines, Conformance & WCAG-EM
  } else if (q.id.startsWith('was-d3')) {
    return 'WAS-D3-A'; // Severity & Prioritization
  } else if (q.id.startsWith('ads-')) {
    return q.section_id || 'ADS-D1-A';
  }
  return 'UNKNOWN';
}

// Universal Question Record Normalizer
function normalizeQuestion(raw, defaultCert = 'CPACC') {
  if (!raw) return null;

  const cert = raw.certification_id || (raw.id?.startsWith('was-') ? 'WAS' : raw.id?.startsWith('ads-') ? 'ADS' : defaultCert);
  const sectionId = mapLegacySection(raw);

  let domainNum = 1;
  if (typeof raw.domain === 'number') {
    domainNum = raw.domain;
  } else if (typeof raw.domain_id === 'string') {
    const match = raw.domain_id.match(/-D(\d)/i);
    if (match) domainNum = parseInt(match[1], 10);
  }

  const resolvedDomainId = raw.domain_id || `${cert}-D${domainNum}`;
  const resolvedDomainName = raw.domainName || domainLabelById.get(resolvedDomainId.toUpperCase()) || `${cert} Domain ${domainNum}`;

  // Tags / Subject derivation
  let tags = [];
  if (Array.isArray(raw.tags)) {
    tags = raw.tags;
  } else if (raw.topic) {
    tags = [raw.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')];
  }

  // Already normalized legacy arcade format
  if (raw.question && Array.isArray(raw.choices)) {
    const legacyCitation = raw.citation || raw.cpaccRef || raw.wasRef || `${cert} Body of Knowledge`;
    return {
      ...raw,
      domain: domainNum,
      domain_id: resolvedDomainId,
      domainName: resolvedDomainName,
      section_id: sectionId,
      concept_id: raw.concept_id || '',
      variant_group_id: raw.variant_group_id || '',
      tags,
      certification: cert,
      citation: legacyCitation,
      cpaccRef: raw.cpaccRef || legacyCitation,
      citationUrl: pickValidCitationUrl(raw)
    };
  }

  // Structured Quiz-Bank schema format
  const questionText = raw.stem || raw.question || 'Accessibility Question';

  const shapes = ['triangle', 'diamond', 'circle', 'square'];
  let choices = [];
  if (raw.type === 'true_false' || typeof raw.answer === 'boolean') {
    const isAnswerTrue = raw.answer === true || String(raw.answer).toLowerCase() === 'true';
    choices = [
      { id: 'A', text: 'True', shape: 'triangle', isCorrect: isAnswerTrue },
      { id: 'B', text: 'False', shape: 'square', isCorrect: !isAnswerTrue }
    ];
  } else if (Array.isArray(raw.options)) {
    const normalizedAnswer = typeof raw.answer === 'string' ? raw.answer.toUpperCase() : raw.answer;
    choices = raw.options.map((opt, idx) => {
      const optId = typeof opt.id === 'string' ? opt.id.toUpperCase() : opt.id;
      return {
        id: optId,
        text: opt.text,
        shape: shapes[idx % shapes.length],
        isCorrect: optId === normalizedAnswer
      };
    });
  } else if (Array.isArray(raw.choices)) {
    choices = raw.choices.map((c, idx) => ({
      ...c,
      shape: c.shape || shapes[idx % shapes.length]
    }));
  }

  const citation = raw.source_refs?.[0]?.locator ||
                   raw.source_refs?.[0]?.source_id ||
                   raw.citation ||
                   raw.cpaccRef ||
                   raw.wasRef ||
                   `${cert} Body of Knowledge`;

  const citationUrl = pickValidCitationUrl(raw);

  // concept_id ends in a counter for ADS (e.g. 'ads-1-1-competency-1'), so a greedy prefix strip
  // yields '1'. Prefer the taxonomy section label; reject purely numeric derivations.
  const conceptTopic = raw.concept_id ? raw.concept_id.replace(/^([a-z0-9]+-)+/i, '').replace(/-/g, ' ').toUpperCase() : '';
  const topic = raw.topic ||
                SECTION_TOPIC_BY_ID.get(String(sectionId || raw.section_id || '').toUpperCase()) ||
                (/^\d+$/.test(conceptTopic) ? '' : conceptTopic) ||
                raw.section_id ||
                'Accessibility Standard';

  const correctAnswer = typeof raw.answer === 'boolean'
    ? (raw.answer ? 'A' : 'B')
    : (typeof raw.answer === 'string' ? raw.answer.toUpperCase() : (choices.find(c => c.isCorrect)?.id || 'A'));

  return {
    id: raw.id,
    question: questionText,
    domain: domainNum,
    domain_id: resolvedDomainId,
    domainName: resolvedDomainName,
    section_id: sectionId,
    concept_id: raw.concept_id || '',
    variant_group_id: raw.variant_group_id || '',
    tags,
    certification: cert,
    topic,
    difficulty: raw.difficulty || 'medium',
    choices,
    correctAnswer,
    explanation: raw.explanation || 'Refer to the official IAAP Body of Knowledge.',
    citation,
    cpaccRef: citation,
    citationUrl,
    funNote: raw.funNote || ''
  };
}

// Load Question Banks (CPACC, WAS & ADS)
export let questionBank = [];

const cpaccPath = path.join(__dirname, '..', 'data', 'questions.json');


const qbCpaccPath = path.join(__dirname, '..', 'data', 'quiz-bank', 'cpacc.json');

const wasPath = path.join(__dirname, '..', 'data', 'questions_was.json');

const qbWasPath = path.join(__dirname, '..', 'data', 'quiz-bank', 'was.json');

const qbAdsPath = path.join(__dirname, '..', 'data', 'quiz-bank', 'ads.json');

try {
  const bankMap = new Map();

  const loadAndIngest = (filePath, cert) => {
    if (fs.existsSync(filePath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (Array.isArray(raw)) {
          raw.forEach(item => {
            const norm = normalizeQuestion(item, cert);
            if (norm && norm.id && !bankMap.has(norm.id)) {
              bankMap.set(norm.id, norm);
            }
          });
        }
      } catch (e) {
        console.error(`Error parsing ${filePath}:`, e.message);
      }
    }
  };

  // Load structured banks first so remediated IDs take precedence over any legacy duplicates
  loadAndIngest(qbCpaccPath, 'CPACC');
  loadAndIngest(cpaccPath, 'CPACC');

  loadAndIngest(qbWasPath, 'WAS');
  loadAndIngest(wasPath, 'WAS');

  loadAndIngest(qbAdsPath, 'ADS');

  questionBank = Array.from(bankMap.values());
  const cpaccTotal = questionBank.filter(q => q.certification === 'CPACC').length;
  const wasTotal = questionBank.filter(q => q.certification === 'WAS').length;
  const adsTotal = questionBank.filter(q => q.certification === 'ADS').length;
  console.log(`Loaded ${questionBank.length} questions total (${cpaccTotal} CPACC, ${wasTotal} WAS, ${adsTotal} ADS).`);
} catch (err) {
  console.error('Failed to load question banks:', err.message);
}

// Load Policy Flaws Bank (Mode 7: Flaw Finder)
const flawsPath = path.join(__dirname, '..', 'data', 'policy_flaws.json');

export let policyFlawsBank = [];

try {
  const data = fs.readFileSync(flawsPath, 'utf8');
  policyFlawsBank = JSON.parse(data);
  console.log(`Loaded ${policyFlawsBank.length} scenarios from policy flaws bank.`);
} catch (err) {
  console.error('Failed to load policy_flaws.json:', err.message);
}

// Load Boundary Cards Bank (Mode 4: Boundary Line Brawl)
const boundaryCardsPath = path.join(__dirname, '..', 'data', 'boundary_cards.json');

export let boundaryCardsBank = [];

try {
  const data = fs.readFileSync(boundaryCardsPath, 'utf8');
  boundaryCardsBank = JSON.parse(data);
  console.log(`Loaded ${boundaryCardsBank.length} cards from boundary cards bank.`);
} catch (err) {
  console.error('Failed to load boundary_cards.json:', err.message);
}

// Load Boss Raids Bank (Mode 8: The Enterprise Boss Raid)
const bossRaidsPath = path.join(__dirname, '..', 'data', 'boss_raids.json');

export let bossRaidsBank = [];

try {
  const data = fs.readFileSync(bossRaidsPath, 'utf8');
  bossRaidsBank = JSON.parse(data);
  console.log(`Loaded ${bossRaidsBank.length} boss raid scenarios from boss raids bank.`);
} catch (err) {
  console.error('Failed to load boss_raids.json:', err.message);
}

export function resolveBossScenario(bossId, certTrack) {
  if (bossId && typeof bossId === 'string') {
    const byId = bossRaidsBank.find(b => b.id === bossId);
    if (byId) return byId;
  }
  const track = String(certTrack || '').toLowerCase();
  if (track === 'was' || track === 'ads' || track === 'cpacc') {
    const byTrack = bossRaidsBank.find(b => (b.certification || 'CPACC').toLowerCase() === track);
    if (byTrack) return byTrack;
  }
  return bossRaidsBank[0] || null;
}

export function buildBossShields(scenario) {
  if (!scenario || !scenario.shields) return {};
  const s = {};
  Object.keys(scenario.shields).forEach(k => {
    s[k] = { ...scenario.shields[k], hp: scenario.shields[k].maxHp };
  });
  return s;
}

export function filterScenariosByCertAndDomain(bank, certTrack, selectedDomain) {
  let pool = [...bank];
  const track = String(certTrack || 'all').toLowerCase();
  if (track !== 'all') {
    const byCert = pool.filter(item => (item.certification || 'CPACC').toLowerCase() === track);
    if (byCert.length > 0) pool = byCert;
  }
  if (selectedDomain && selectedDomain !== 'all') {
    const rawDomain = String(selectedDomain).trim().toLowerCase();
    let byDom = pool;
    if (rawDomain.includes(':')) {
      const [domCert, domNumStr] = rawDomain.split(':');
      const domNum = parseInt(domNumStr, 10);
      if (!Number.isNaN(domNum)) {
        byDom = pool.filter(item => (item.certification || 'CPACC').toLowerCase() === domCert && item.domain === domNum);
      }
    } else {
      const domNum = parseInt(rawDomain, 10);
      if (!Number.isNaN(domNum)) {
        byDom = pool.filter(item => item.domain === domNum);
      }
    }
    if (byDom.length > 0) pool = byDom;
  }
  return pool;
}
