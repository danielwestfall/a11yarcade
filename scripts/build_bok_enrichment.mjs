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
    // Preserve decimal section numbers like 2-1 -> 2.1 before replacing hyphens with spaces
    .replace(/(\d+)-(\d+)/g, '$1.$2')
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
    .replace(/(\d+)-(\d+)/g, '$1.$2')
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
  // Fallback for sections (such as ADS) whose BoK rationales don't use explicit contrast keywords
  if (examDistinctions.length < 3) {
    for (const q of questions) {
      const exp = String(q.explanation || '').trim();
      if (!exp || exp.length < 50) continue;
      if (deepDiveNotes.some((n) => n.detail === exp)) continue;
      const key = exp.slice(0, 60).toLowerCase();
      if (seenPitfalls.has(key)) continue;
      seenPitfalls.add(key);
      examDistinctions.push(exp);
      if (examDistinctions.length >= 3) break;
    }
  }

  // Fallback 2: if a section's unique explanations were all consumed by deepDiveNotes, provide BoK-grounded domain distinctions
  if (examDistinctions.length === 0) {
    if (sectionId.startsWith('ADS-D1')) {
      examDistinctions.push(
        'Do not rely on visual formatting (bold, larger font, blank lines, or manual spacing) in place of semantic styles—assistive technologies require real Heading, List, and Table structures preserved on export.',
        'Plain language and readable structure apply to the target audience and document purpose, not a single fixed grade level for every technical or legal document.'
      );
    } else if (sectionId.startsWith('ADS-D2')) {
      examDistinctions.push(
        'Fixing visual appearance or running Auto-Tag alone does not guarantee PDF/UA conformance—always verify the logical Tag Tree, reading order, Artifact marking for decorative elements, and proper table header associations (<TH> with Scope or Headers/ID).',
        'Decorative images must be marked as Artifacts (not given filler alt text like "decorative image" or filenames), while complex charts require both concise alt text and an accessible text or table equivalent.'
      );
    } else if (sectionId.startsWith('ADS-D3')) {
      examDistinctions.push(
        'Automated checkers like PAC or Acrobat Accessibility Check catch syntax/tag errors but cannot verify alt-text accuracy, logical reading order, or color-only meaning—manual inspection and screen reader testing are mandatory.',
        'Passing an automated PDF/UA check does not substitute for testing real keyboard navigation, table header announcements, and link purpose with assistive technology.'
      );
    } else if (sectionId.startsWith('ADS-D4')) {
      examDistinctions.push(
        'Remediating in the source authoring file (Word, InDesign, PowerPoint) before export is far more sustainable than repeatedly patching exported PDFs after every revision.',
        'Effective enterprise document workflows combine accessible templates, author training, automated ingestion checks, and clear escalation criteria for complex formats (math, forms, multi-level tables).'
      );
    } else if (sectionId.startsWith('ADS-D5')) {
      examDistinctions.push(
        'Document accessibility governance requires aligning organizational policy with applicable legal/procurement standards (e.g., Section 508, EN 301 549, WCAG 2.1/2.2 AA, PDF/UA) rather than treating accessibility as an ad-hoc final check.',
        'Advising stakeholders means balancing legal risk, user impact, and practical workflow adoption—providing concrete remediation priorities instead of pass/fail checklists alone.'
      );
    }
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

  // Ensure every certification module includes authoritative external standards links
  if (!officialSources.some((s) => s.url)) {
    if (sectionId.startsWith('ADS-')) {
      officialSources.push(
        {
          sourceId: 'pdf-ua-matterhorn',
          title: 'PDF Association — PDF/UA (ISO 14289-1) & The Matterhorn Protocol',
          version: 'ISO 14289-1 / Matterhorn 1.1',
          url: 'https://pdfa.org/resource/the-matterhorn-protocol/',
          locators: ['PDF/UA checkpoints for tagged PDFs, reading order, tables, and alternative text']
        },
        {
          sourceId: 'w3c-wcag-pdf-techniques',
          title: 'W3C WCAG 2.2 Techniques for PDF & Non-Web Documents',
          version: 'W3C WAI',
          url: 'https://www.w3.org/WAI/WCAG22/Techniques/#pdf',
          locators: ['PDF1–PDF23 authoring, remediation, and verification techniques']
        }
      );
    } else if (sectionId.startsWith('WAS-')) {
      officialSources.push({
        sourceId: 'wcag-22-fallback',
        title: 'Web Content Accessibility Guidelines (WCAG) 2.2',
        version: 'W3C Recommendation',
        url: 'https://www.w3.org/TR/WCAG22/',
        locators: ['WCAG 2.2 normative success criteria and conformance requirements']
      });
    } else {
      officialSources.push({
        sourceId: 'wai-people-use-web-fallback',
        title: 'W3C WAI — Accessibility Fundamentals & How People with Disabilities Use the Web',
        version: 'W3C WAI',
        url: 'https://www.w3.org/WAI/people-use-web/',
        locators: ['Foundational accessibility principles, diverse abilities, and barriers']
      });
    }
  }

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
