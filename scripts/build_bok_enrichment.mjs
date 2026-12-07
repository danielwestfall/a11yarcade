// Builds client/src/data/academy/bokStudyEnrichment.json from the official BoK-audited
// quiz banks (CPACC, WAS, ADS) and sources.json so every Academy module's Core Concepts
// & Guide tab includes rich BoK deep-dive notes, exam distinctions, key terms, and clickable sources.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const bankDir = path.join(root, 'client', 'src', 'data', 'quiz-bank');

const sourcesList = JSON.parse(fs.readFileSync(path.join(bankDir, 'sources.json'), 'utf8'));
const sourcesById = new Map(sourcesList.map((s) => [s.source_id, s]));

const allQuestions = [
  ...JSON.parse(fs.readFileSync(path.join(bankDir, 'cpacc.json'), 'utf8')),
  ...JSON.parse(fs.readFileSync(path.join(bankDir, 'was.json'), 'utf8')),
  ...JSON.parse(fs.readFileSync(path.join(bankDir, 'ads-1.json'), 'utf8')),
  ...JSON.parse(fs.readFileSync(path.join(bankDir, 'ads-2.json'), 'utf8'))
];

const ACRONYMS = new Map([
  ['wcag', 'WCAG'],
  ['aria', 'ARIA'],
  ['wai', 'WAI'],
  ['html', 'HTML'],
  ['css', 'CSS'],
  ['dom', 'DOM'],
  ['spa', 'SPA'],
  ['pdf', 'PDF'],
  ['pdfua', 'PDF/UA'],
  ['ocr', 'OCR'],
  ['pac', 'PAC'],
  ['at', 'AT'],
  ['ud', 'Universal Design'],
  ['udl', 'UDL'],
  ['vpat', 'VPAT'],
  ['acr', 'ACR'],
  ['ict', 'ICT'],
  ['ada', 'ADA'],
  ['crpd', 'UN CRPD'],
  ['aoda', 'AODA'],
  ['en', 'EN'],
  ['eaa', 'EAA'],
  ['act', 'ACT'],
  ['qa', 'QA'],
  ['cpacc', 'CPACC'],
  ['was', 'WAS'],
  ['ads', 'ADS'],
  ['iaap', 'IAAP'],
  ['pour', 'POUR'],
  ['nvda', 'NVDA'],
  ['jaws', 'JAWS'],
  ['ios', 'iOS'],
  ['ua', 'UA'],
  ['em', 'EM']
]);

function humanizeConceptId(conceptId) {
  const cleaned = String(conceptId || '')
    .replace(/^(cpacc|was|ads)-d\d+-[a-z]-/i, '')
    .replace(/^(cpacc|was|ads)-/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!cleaned) return 'Core BoK Concept';
  return cleaned
    .split(/\s+/)
    .map((w) => {
      const low = w.toLowerCase();
      if (ACRONYMS.has(low)) return ACRONYMS.get(low);
      return low.charAt(0).toUpperCase() + low.slice(1);
    })
    .join(' ');
}

function humanizeTag(tag) {
  return String(tag || '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => {
      const low = w.toLowerCase();
      if (ACRONYMS.has(low)) return ACRONYMS.get(low);
      return low.charAt(0).toUpperCase() + low.slice(1);
    })
    .join(' ');
}

const bySection = new Map();
for (const q of allQuestions) {
  if (!q.section_id) continue;
  if (!bySection.has(q.section_id)) bySection.set(q.section_id, []);
  bySection.get(q.section_id).push(q);
}

const enrichment = {};

for (const [sectionId, questions] of bySection.entries()) {
  // 1. Group by concept_id and pick the richest, clearest BoK explanation per concept
  const byConcept = new Map();
  for (const q of questions) {
    const cid = q.concept_id || q.id;
    const exp = String(q.explanation || '').trim();
    if (!exp || exp.length < 40) continue;
    const existing = byConcept.get(cid);
    if (!existing || exp.length > existing.detail.length) {
      const primaryRef = Array.isArray(q.source_refs) && q.source_refs[0] ? q.source_refs[0] : null;
      byConcept.set(cid, {
        conceptId: cid,
        title: humanizeConceptId(cid),
        detail: exp,
        locator: primaryRef?.locator || null
      });
    }
  }

  const deepDiveNotes = Array.from(byConcept.values())
    .sort((a, b) => b.detail.length - a.detail.length)
    .slice(0, 6)
    .map(({ title, detail, locator }) => ({ title, detail, locator }));

  // 2. Extract high-value Exam Distinctions / Pitfalls (explanations highlighting contrasts/nuances)
  const contrastPattern = /\b(rather than|unlike|instead of|does not|do not|cannot|must not|whereas|however|not just|not merely|distinguish|contrast|pitfall|misconception)\b/i;
  const seenPitfalls = new Set();
  const examDistinctions = [];
  for (const q of questions) {
    const exp = String(q.explanation || '').trim();
    if (!exp || exp.length < 55 || !contrastPattern.test(exp)) continue;
    // Skip if already used verbatim in deepDiveNotes
    if (deepDiveNotes.some((n) => n.detail === exp)) continue;
    const key = exp.slice(0, 60).toLowerCase();
    if (seenPitfalls.has(key)) continue;
    seenPitfalls.add(key);
    examDistinctions.push(exp);
    if (examDistinctions.length >= 3) break;
  }

  // 3. Deduplicated official sources with exact BoK locators and clickable URLs
  const sourceMap = new Map();
  for (const q of questions) {
    for (const ref of q.source_refs || []) {
      const sid = ref.source_id;
      if (!sid) continue;
      const meta = sourcesById.get(sid);
      if (!sourceMap.has(sid)) {
        const urlCandidate = ref.url || meta?.url || null;
        const externalUrl = urlCandidate && /^https?:\/\//i.test(urlCandidate) ? urlCandidate : null;
        sourceMap.set(sid, {
          sourceId: sid,
          title: meta?.title || sid,
          version: meta?.version || '',
          url: externalUrl,
          locators: new Set()
        });
      }
      if (ref.locator) {
        sourceMap.get(sid).locators.add(ref.locator.trim());
      }
    }
  }

  const officialSources = Array.from(sourceMap.values()).map((s) => ({
    sourceId: s.sourceId,
    title: s.title,
    version: s.version,
    url: s.url,
    locators: Array.from(s.locators).slice(0, 4)
  }));

  // 4. Key BoK tags/terms for quick scanning
  const tagCounts = new Map();
  for (const q of questions) {
    for (const t of q.tags || []) {
      const clean = String(t).trim().toLowerCase();
      if (!clean || clean.length < 2) continue;
      tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
    }
  }
  const keyTerms = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([t]) => humanizeTag(t));

  enrichment[sectionId] = {
    questionCount: questions.length,
    deepDiveNotes,
    examDistinctions,
    officialSources,
    keyTerms
  };
}

const outPath = path.join(root, 'client', 'src', 'data', 'academy', 'bokStudyEnrichment.json');
fs.writeFileSync(outPath, JSON.stringify(enrichment, null, 2), 'utf8');
console.log(`Wrote BoK study enrichment for ${Object.keys(enrichment).length} sections -> ${outPath}`);
