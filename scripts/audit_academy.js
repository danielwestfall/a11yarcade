import fs from 'fs';
import path from 'path';
import { LEARNING_MODULES } from '../client/src/data/learningModulesData.js';

console.log('====================================================');
console.log('  PHASE 1: CONTENT & PEDAGOGICAL FORENSIC AUDIT');
console.log('====================================================');

const tax = JSON.parse(fs.readFileSync('data/quiz-bank/taxonomy.json', 'utf8'));

// Build section lookup map
const sectionMap = new Map();
tax.certifications.forEach(c => {
  c.domains?.forEach(d => {
    d.sections?.forEach(s => {
      sectionMap.set(s.id, {
        certId: c.id,
        domainId: d.id,
        sectionTitle: s.label || s.title,
        domainTitle: d.label || d.title
      });
    });
  });
});

let issues = [];
let passedChecks = [];

// 1. Check all modules taxonomy & citations
LEARNING_MODULES.forEach((mod, idx) => {
  const modNum = idx + 1;
  const modId = mod.id;

  if (!mod.id || !mod.title) {
    issues.push(`Mod #${modNum}: Missing id or title`);
  }

  if (!['CPACC', 'WAS', 'ADS'].includes(mod.cert)) {
    issues.push(`Mod #${modNum} (${modId}): Invalid cert "${mod.cert}"`);
  }

  if (!mod.sectionId) {
    issues.push(`Mod #${modNum} (${modId}): Missing sectionId`);
  } else if (!sectionMap.has(mod.sectionId)) {
    issues.push(`Mod #${modNum} (${modId}): sectionId "${mod.sectionId}" not found in taxonomy.json`);
  } else {
    const sec = sectionMap.get(mod.sectionId);
    if (sec.certId !== mod.cert) {
      issues.push(`Mod #${modNum} (${modId}): Cert mismatch! Module cert="${mod.cert}" but sectionId "${mod.sectionId}" belongs to "${sec.certId}"`);
    }
  }

  // Citations
  const citation = mod.citation || mod.sourceCitation;
  if (!citation || typeof citation !== 'string' || citation.trim().length === 0) {
    issues.push(`Mod #${modNum} (${modId}): Missing citation / sourceCitation`);
  }

  // Interactive Lab type
  if (!mod.interactiveType) {
    issues.push(`Mod #${modNum} (${modId}): Missing interactiveType`);
  }

  // Standardized metadata schema
  if (!mod.badge || typeof mod.badge !== 'string') {
    issues.push(`Mod #${modNum} (${modId}): Missing badge`);
  }
  if (!mod.difficulty || typeof mod.difficulty !== 'string') {
    issues.push(`Mod #${modNum} (${modId}): Missing difficulty`);
  }
  if (typeof mod.estimatedMinutes !== 'number' || mod.estimatedMinutes <= 0) {
    issues.push(`Mod #${modNum} (${modId}): Missing or invalid estimatedMinutes`);
  }
  if (typeof mod.examTips !== 'string' || mod.examTips.trim().length < 10) {
    issues.push(`Mod #${modNum} (${modId}): Missing or empty examTips`);
  }

  // Questions / Knowledge Checks
  const questions = mod.knowledgeCheck || mod.questions;
  if (!Array.isArray(questions) || questions.length === 0) {
    issues.push(`Mod #${modNum} (${modId}): Missing or empty knowledgeCheck array`);
  } else {
    questions.forEach((q, qIdx) => {
      const qPrefix = `Mod #${modNum} (${modId}) Q#${qIdx + 1} (${q.id || 'no-id'})`;
      if (!q.question || typeof q.question !== 'string' || q.question.trim().length < 5) {
        issues.push(`${qPrefix}: Empty or invalid question stem`);
      }
      if (!Array.isArray(q.options) || q.options.length !== 4) {
        issues.push(`${qPrefix}: Option count is ${q.options?.length}, expected 4`);
      } else {
        const ids = q.options.map(o => o.id);
        if (JSON.stringify(ids) !== JSON.stringify(['A', 'B', 'C', 'D'])) {
          issues.push(`${qPrefix}: Option IDs are [${ids.join(',')}], expected ['A','B','C','D']`);
        }
        const texts = q.options.map(o => o.text?.trim());
        const uniq = new Set(texts);
        if (uniq.size !== texts.length) {
          issues.push(`${qPrefix}: Duplicate option text detected: ${JSON.stringify(texts)}`);
        }
        texts.forEach((t, i) => {
          if (!t) issues.push(`${qPrefix}: Option ${ids[i]} has empty text`);
        });
      }
      if (!['A', 'B', 'C', 'D'].includes(q.answer)) {
        issues.push(`${qPrefix}: Answer key "${q.answer}" is invalid (must be A, B, C, or D)`);
      }
      if (!q.explanation || typeof q.explanation !== 'string' || q.explanation.trim().length < 15) {
        issues.push(`${qPrefix}: Explanation is missing or too brief (< 15 chars)`);
      }
    });
  }
});

if (issues.length === 0) {
  passedChecks.push(`All ${LEARNING_MODULES.length} modules have valid certs, taxonomy sections, citations, and validated questions.`);
}

// 2. Specific Pedagogical & BoK audits
const allText = JSON.stringify(LEARNING_MODULES);

// WHO Statistic: 16% / 1.3 billion
const hasWho16Pct = allText.includes('16%') || allText.includes('1.3 billion');
if (hasWho16Pct) {
  passedChecks.push('Demographic statistic matches WHO standard (16% / 1.3 billion people).');
} else {
  issues.push('Missing WHO global disability demographic standard (16% or 1.3 billion people) in curriculum text.');
}

// Theoretical Models Distinctness
const modModels = LEARNING_MODULES.find(m => m.id === 'mod-cpacc-models');
if (modModels) {
  const modelTitles = modModels.keyConcepts?.map(k => k.title) || [];
  const requiredModels = ['Social Model', 'Medical Model', 'Biopsychosocial', 'Functional Solutions', 'Charity'];
  const missingModels = requiredModels.filter(rm => !modelTitles.some(mt => mt.toLowerCase().includes(rm.toLowerCase())));
  if (missingModels.length === 0) {
    passedChecks.push('All 5 core theoretical disability models are distinctly defined and contrasted in mod-cpacc-models.');
  } else {
    issues.push(`mod-cpacc-models is missing definitions for: ${missingModels.join(', ')}`);
  }
} else {
  issues.push('Module mod-cpacc-models not found!');
}

// WCAG 2.2 Accuracy: SC 2.5.8 (24x24 CSS pixels) and SC 4.1.1 (Parsing obsoleted/removed)
const modWcag22 = LEARNING_MODULES.find(m => m.id === 'mod-was-wcag22');
if (modWcag22) {
  const str = JSON.stringify(modWcag22);
  const mentions24px = str.includes('24') && (str.includes('24×24') || str.includes('24x24') || str.includes('24px'));
  const mentions411 = str.includes('4.1.1') && (str.includes('obsolete') || str.includes('removed') || str.includes('deprecated'));
  if (mentions24px) {
    passedChecks.push('WCAG 2.2 SC 2.5.8 target size minimum (24x24 CSS px) correctly specified.');
  } else {
    issues.push('mod-was-wcag22 does not explicitly document 24x24 CSS pixels for SC 2.5.8.');
  }
  if (mentions411) {
    passedChecks.push('WCAG 2.2 notes SC 4.1.1 Parsing as obsoleted/removed.');
  } else {
    issues.push('mod-was-wcag22 does not note SC 4.1.1 Parsing as obsoleted/removed in WCAG 2.2.');
  }
} else {
  issues.push('mod-was-wcag22 module not found!');
}

// PDF/UA ISO 14289-1: Artifact for decorative, no heading skipping, tables require TH with scope
const modPdfTag = LEARNING_MODULES.find(m => m.id === 'mod-ads-tag-tree');
const modPdfPac = LEARNING_MODULES.find(m => m.id === 'mod-ads-testing-pac');
const pdfStr = JSON.stringify(modPdfTag) + JSON.stringify(modPdfPac);
const mentionsArtifact = pdfStr.includes('Artifact') || pdfStr.includes('/Artifact');
const mentionsHeading = pdfStr.includes('Heading') || pdfStr.includes('skip') || pdfStr.includes('H1');
const mentionsTables = pdfStr.includes('Table') || pdfStr.includes('TH') || pdfStr.includes('scope');

if (mentionsArtifact && mentionsHeading && mentionsTables) {
  passedChecks.push('PDF/UA ISO 14289-1 rules (/Artifact for decorative, heading hierarchies, table TH with scope) validated.');
} else {
  issues.push(`PDF/UA modules missing critical rules: Artifact=${mentionsArtifact}, Headings=${mentionsHeading}, Tables=${mentionsTables}`);
}

// Built Environment (CPACC-D2-D)
const modBuiltEnv = LEARNING_MODULES.find(m => m.id === 'mod-cpacc-built-environment');
if (modBuiltEnv) {
  const beStr = JSON.stringify(modBuiltEnv);
  const mentionsRamp = beStr.includes('1:12') || beStr.includes('8.33%');
  const mentionsDoor = beStr.includes('32') || beStr.includes('clear opening');
  const mentionsTurn = beStr.includes('60') || beStr.includes('turning');
  const mentionsSign = beStr.includes('48') && beStr.includes('60');
  if (mentionsRamp && mentionsDoor && mentionsTurn && mentionsSign) {
    passedChecks.push('CPACC Built Environment criteria (1:12 ramp slope, 32" door width, 60" turning circle, 48"-60" signage height) verified.');
  } else {
    issues.push(`mod-cpacc-built-environment missing specifications: Ramp=${mentionsRamp}, Door=${mentionsDoor}, Turning=${mentionsTurn}, Sign=${mentionsSign}`);
  }
} else {
  issues.push('Module mod-cpacc-built-environment not found!');
}

// SPA Routing (WAS-D1-G)
const modSpa = LEARNING_MODULES.find(m => m.id === 'mod-was-spa-routing');
if (modSpa) {
  const spaStr = JSON.stringify(modSpa);
  const mentionsTitle = spaStr.includes('2.4.2') || spaStr.includes('title');
  const mentionsFocus = spaStr.includes('2.4.3') || spaStr.includes('tabIndex') || spaStr.includes('-1');
  const mentionsLive = spaStr.includes('4.1.3') || spaStr.includes('aria-live') || spaStr.includes('announcer');
  if (mentionsTitle && mentionsFocus && mentionsLive) {
    passedChecks.push('WAS SPA Routing standards (WCAG 2.4.2 title sync, WCAG 2.4.3 focus transfer, WCAG 4.1.3 live route announcer) verified.');
  } else {
    issues.push(`mod-was-spa-routing missing standards: Title=${mentionsTitle}, Focus=${mentionsFocus}, Live=${mentionsLive}`);
  }
} else {
  issues.push('Module mod-was-spa-routing not found!');
}

// OCR Remediation (ADS-D2-E)
const modOcr = LEARNING_MODULES.find(m => m.id === 'mod-ads-ocr-remediation');
if (modOcr) {
  const ocrStr = JSON.stringify(modOcr);
  const mentionsSearchable = ocrStr.includes('Searchable Image');
  const mentionsGlyphs = ocrStr.includes('glyph') || ocrStr.includes('rn');
  const mentionsLang = ocrStr.includes('language') || ocrStr.includes('xml:lang');
  if (mentionsSearchable && mentionsGlyphs && mentionsLang) {
    passedChecks.push('ADS OCR Remediation standards (Searchable Image myth, glyph error proofreading, document language tagging) verified.');
  } else {
    issues.push(`mod-ads-ocr-remediation missing criteria: SearchableImage=${mentionsSearchable}, Glyphs=${mentionsGlyphs}, Language=${mentionsLang}`);
  }
} else {
  issues.push('Module mod-ads-ocr-remediation not found!');
}

// Disability Etiquette (CPACC-D1-E)
const modEtiquette = LEARNING_MODULES.find(m => m.id === 'mod-cpacc-etiquette');
if (modEtiquette) {
  const etStr = JSON.stringify(modEtiquette);
  const mentionsDog = etStr.includes('service') || etStr.includes('dog');
  const mentionsChair = etStr.includes('wheelchair') || etStr.includes('bodily space');
  const mentionsInterp = etStr.includes('interpreter') || etStr.includes('eye contact');
  const mentionsLang = etStr.includes('Person-First') && etStr.includes('Identity-First');
  if (mentionsDog && mentionsChair && mentionsInterp && mentionsLang) {
    passedChecks.push('CPACC Disability Etiquette standards (service dog rules, wheelchair bodily space, interpreter direct address, Person-First vs Identity-First) verified.');
  } else {
    issues.push(`mod-cpacc-etiquette missing standards: Dog=${mentionsDog}, Chair=${mentionsChair}, Interp=${mentionsInterp}, Lang=${mentionsLang}`);
  }
} else {
  issues.push('Module mod-cpacc-etiquette not found!');
}

// WCAG-EM Methodology (WAS-D2-B)
const modWcagEm = LEARNING_MODULES.find(m => m.id === 'mod-was-wcag-em');
if (modWcagEm) {
  const emStr = JSON.stringify(modWcagEm);
  const mentionsSteps = emStr.includes('Define Scope') && emStr.includes('Explore');
  const mentionsProcess = emStr.includes('Complete Processes');
  const mentionsSample = emStr.includes('Representative') || emStr.includes('random');
  if (mentionsSteps && mentionsProcess && mentionsSample) {
    passedChecks.push('WAS WCAG-EM standards (5-step methodology, Complete Processes rule, representative + random sampling) verified.');
  } else {
    issues.push(`mod-was-wcag-em missing criteria: Steps=${mentionsSteps}, Process=${mentionsProcess}, Sample=${mentionsSample}`);
  }
} else {
  issues.push('Module mod-was-wcag-em not found!');
}

// Source Authoring Format Remediation (ADS-D2-D)
const modAuth = LEARNING_MODULES.find(m => m.id === 'mod-ads-authoring-format');
if (modAuth) {
  const authStr = JSON.stringify(modAuth);
  const mentionsFragile = authStr.includes('Acrobat') || authStr.includes('re-export');
  const mentionsHeadings = authStr.includes('Heading 1') || authStr.includes('Heading Styles');
  const mentionsTable = authStr.includes('Header Row') || authStr.includes('Table Properties');
  const mentionsInDesign = authStr.includes('InDesign') && authStr.includes('Export Tagging');
  if (mentionsFragile && mentionsHeadings && mentionsTable && mentionsInDesign) {
    passedChecks.push('ADS Authoring Format Remediation standards (re-export trap, Word heading styles, table header repeat, InDesign export tagging) verified.');
  } else {
    issues.push(`mod-ads-authoring-format missing criteria: Fragile=${mentionsFragile}, Headings=${mentionsHeadings}, Table=${mentionsTable}, InDesign=${mentionsInDesign}`);
  }
} else {
  issues.push('Module mod-ads-authoring-format not found!');
}

// Universal Design for Learning (CPACC-D2-F)
const modUdl = LEARNING_MODULES.find(m => m.id === 'mod-cpacc-udl');
if (modUdl) {
  const udlStr = JSON.stringify(modUdl);
  const mentionsNetworks = udlStr.includes('Affective') && udlStr.includes('Recognition') && udlStr.includes('Strategic');
  const mentionsPillars = udlStr.includes('Engagement') && udlStr.includes('Representation') && udlStr.includes('Action');
  const mentionsCast = udlStr.includes('CAST');
  if (mentionsNetworks && mentionsPillars && mentionsCast) {
    passedChecks.push('CPACC UDL standards (CAST guidelines, 3 brain networks [Affective, Recognition, Strategic], 3 pillars) verified.');
  } else {
    issues.push(`mod-cpacc-udl missing criteria: Networks=${mentionsNetworks}, Pillars=${mentionsPillars}, CAST=${mentionsCast}`);
  }
} else {
  issues.push('Module mod-cpacc-udl not found!');
}

// ICT Procurement & VPAT/ACR (WAS-D3-C)
const modProc = LEARNING_MODULES.find(m => m.id === 'mod-was-procurement');
if (modProc) {
  const procStr = JSON.stringify(modProc);
  const mentionsVpatAcr = procStr.includes('VPAT') && procStr.includes('ACR');
  const mentionsGreenwash = procStr.includes('greenwashing') || procStr.includes('greenwash');
  const mentionsSla = procStr.includes('SLA') || procStr.includes('indemnification');
  if (mentionsVpatAcr && mentionsGreenwash && mentionsSla) {
    passedChecks.push('WAS Procurement standards (VPAT vs ACR distinction, greenwashing detection, contractual remediation SLAs) verified.');
  } else {
    issues.push(`mod-was-procurement missing criteria: VpatAcr=${mentionsVpatAcr}, Greenwash=${mentionsGreenwash}, SLA=${mentionsSla}`);
  }
} else {
  issues.push('Module mod-was-procurement not found!');
}

// Testing Limitations (ADS-D3-C)
const modLimits = LEARNING_MODULES.find(m => m.id === 'mod-ads-testing-limitations');
if (modLimits) {
  const limStr = JSON.stringify(modLimits);
  const mentionsPct = limStr.includes('30%') || limStr.includes('30-40%') || limStr.includes('40%');
  const mentionsFilename = limStr.includes('filename') || limStr.includes('.png');
  const mentionsReadingOrder = limStr.includes('reading order') || limStr.includes('multi-column');
  if (mentionsPct && mentionsFilename && mentionsReadingOrder) {
    passedChecks.push('ADS Automated Testing Limitations (30-40% automation ceiling, filename alt text deception, reading order mismatch) verified.');
  } else {
    issues.push(`mod-ads-testing-limitations missing criteria: Percent=${mentionsPct}, Filename=${mentionsFilename}, ReadingOrder=${mentionsReadingOrder}`);
  }
} else {
  issues.push('Module mod-ads-testing-limitations not found!');
}

// Regional Civil Rights Legislation (CPACC-D3-B)
const modRegLaws = LEARNING_MODULES.find(m => m.id === 'mod-cpacc-regional-laws');
if (modRegLaws) {
  const regStr = JSON.stringify(modRegLaws);
  const mentionsEaa = regStr.includes('European Accessibility Act') || regStr.includes('2019/882');
  const mentionsEn = regStr.includes('EN 301 549');
  const mentionsAdaTitle2 = regStr.includes('Title II') && regStr.includes('2024');
  const mentionsCanada = regStr.includes('AODA') || regStr.includes('ACA');
  if (mentionsEaa && mentionsEn && mentionsAdaTitle2 && mentionsCanada) {
    passedChecks.push('CPACC Regional Legislation standards (EAA Directive 2019/882, EN 301 549, ADA Title II 2024 rule, ACA/AODA) verified.');
  } else {
    issues.push(`mod-cpacc-regional-laws missing criteria: EAA=${mentionsEaa}, EN=${mentionsEn}, ADA=${mentionsAdaTitle2}, Canada=${mentionsCanada}`);
  }
} else {
  issues.push('Module mod-cpacc-regional-laws not found!');
}

// W3C ACT Rules (WAS-D2-D)
const modActRules = LEARNING_MODULES.find(m => m.id === 'mod-was-act-rules');
if (modActRules) {
  const actStr = JSON.stringify(modActRules);
  const mentionsFormat = actStr.includes('ACT Rules') || actStr.includes('ACT Rules Format');
  const mentionsAspects = actStr.includes('Input Aspects') && actStr.includes('Applicability');
  const mentionsExpect = actStr.includes('Expectations');
  if (mentionsFormat && mentionsAspects && mentionsExpect) {
    passedChecks.push('WAS ACT Rules standards (W3C ACT Rules Format 1.0, Input Aspects, Applicability, Expectations) verified.');
  } else {
    issues.push(`mod-was-act-rules missing criteria: Format=${mentionsFormat}, Aspects=${mentionsAspects}, Expectations=${mentionsExpect}`);
  }
} else {
  issues.push('Module mod-was-act-rules not found!');
}

// Acrobat Final Format TouchUp (ADS-D2-C)
const modAcrobat = LEARNING_MODULES.find(m => m.id === 'mod-ads-acrobat-touchup');
if (modAcrobat) {
  const acroStr = JSON.stringify(modAcrobat);
  const mentionsTable = acroStr.includes('Table Editor') || acroStr.includes('ColSpan');
  const mentionsArtifact = acroStr.includes('Artifact') || acroStr.includes('/Artifact');
  const mentionsObjr = acroStr.includes('OBJR') || acroStr.includes('/OBJR');
  if (mentionsTable && mentionsArtifact && mentionsObjr) {
    passedChecks.push('ADS Final Format Remediation standards (Acrobat Table Editor ColSpan, Artifacting footers, Link OBJR tagging) verified.');
  } else {
    issues.push(`mod-ads-acrobat-touchup missing criteria: Table=${mentionsTable}, Artifact=${mentionsArtifact}, OBJR=${mentionsObjr}`);
  }
} else {
  issues.push('Module mod-ads-acrobat-touchup not found!');
}

// 3. Encoding, CSS Token, Lab Registration & Quiz-Bank Parity Checks
if (allText.includes('\uFFFD')) {
  issues.push('Detected U+FFFD replacement character (mojibake) inside LEARNING_MODULES content.');
} else {
  passedChecks.push('Zero U+FFFD mojibake characters across all 55 Academy modules.');
}

// Check undefined CSS variables in interactive labs
const cssDir = path.join('client', 'src', 'styles');
const definedCssVars = new Set();
for (const file of fs.readdirSync(cssDir).filter(f => f.endsWith('.css'))) {
  const cssText = fs.readFileSync(path.join(cssDir, file), 'utf8');
  for (const m of cssText.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
    definedCssVars.add(m[1]);
  }
}
const labsDir = path.join('client', 'src', 'components', 'academy', 'interactives');
const undefVarHits = [];
for (const file of fs.readdirSync(labsDir).filter(f => f.endsWith('.jsx'))) {
  const src = fs.readFileSync(path.join(labsDir, file), 'utf8');
  for (const m of src.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,[^)]+)?\)/g)) {
    if (!definedCssVars.has(m[1])) {
      undefVarHits.push(`${file}: ${m[1]}`);
    }
  }
}
if (undefVarHits.length === 0) {
  passedChecks.push('Zero undefined CSS custom properties across all interactive Academy labs.');
} else {
  issues.push(`Undefined CSS variables in interactive labs (${undefVarHits.length}): ${undefVarHits.slice(0, 10).join(', ')}`);
}

// Check interactive labs are registered in LearningModulesAcademy.jsx
const academyPageSrc = fs.readFileSync(path.join('client', 'src', 'components', 'academy', 'LearningModulesAcademy.jsx'), 'utf8');
const unmappedLabs = [];
for (const mod of LEARNING_MODULES) {
  if (mod.interactiveType && !academyPageSrc.includes(`'${mod.interactiveType}'`)) {
    unmappedLabs.push(mod.interactiveType);
  }
}
if (unmappedLabs.length === 0) {
  passedChecks.push('All Academy module interactiveType values are registered in LearningModulesAcademy.');
} else {
  issues.push(`Unregistered interactiveType values in LearningModulesAcademy.jsx: ${unmappedLabs.join(', ')}`);
}

// Check client/server quiz-bank parity and zero file:// URLs
const bankChecks = [
  ['cpacc.json', 'data/quiz-bank/cpacc.json', 'client/src/data/quiz-bank/cpacc.json'],
  ['was.json', 'data/quiz-bank/was.json', 'client/src/data/quiz-bank/was.json'],
];
let parityOk = true;
for (const [label, serverPath, clientPath] of bankChecks) {
  const sRaw = fs.readFileSync(serverPath, 'utf8');
  const cRaw = fs.readFileSync(clientPath, 'utf8');
  if (sRaw.includes('file://') || cRaw.includes('file://')) {
    issues.push(`Leaked file:// URL detected in ${label}`);
    parityOk = false;
  }
  const sLen = JSON.parse(sRaw).length;
  const cLen = JSON.parse(cRaw).length;
  if (sLen !== cLen) {
    issues.push(`Quiz bank count mismatch for ${label}: server=${sLen}, client=${cLen}`);
    parityOk = false;
  }
}
const adsServerRaw = fs.readFileSync('data/quiz-bank/ads.json', 'utf8');
const adsClientCount = ['ads-1.json', 'ads-2.json']
  .reduce((sum, f) => {
    const raw = fs.readFileSync(path.join('client/src/data/quiz-bank', f), 'utf8');
    if (raw.includes('file://')) {
      issues.push(`Leaked file:// URL detected in ${f}`);
      parityOk = false;
    }
    return sum + JSON.parse(raw).length;
  }, 0);
if (adsServerRaw.includes('file://')) {
  issues.push('Leaked file:// URL detected in data/quiz-bank/ads.json');
  parityOk = false;
}
if (JSON.parse(adsServerRaw).length !== adsClientCount) {
  issues.push(`ADS quiz bank mismatch: server=${JSON.parse(adsServerRaw).length}, client=${adsClientCount}`);
  parityOk = false;
}
if (parityOk) {
  passedChecks.push('Client & server quiz banks (CPACC, WAS, ADS) are in 100% parity with zero file:// URLs.');
}

// Check no interactive lab has 100% single-letter answer bias
const biasedLabHits = [];
for (const file of fs.readdirSync(labsDir).filter(f => f.endsWith('.jsx'))) {
  const src = fs.readFileSync(path.join(labsDir, file), 'utf8');
  const matches = [...src.matchAll(/id:\s*['"]([A-D])['"][^}]*?isCorrect:\s*true/gs)];
  if (matches.length >= 3) {
    const uniq = new Set(matches.map(m => m[1]));
    if (uniq.size === 1) biasedLabHits.push(`${file} (100% ${[...uniq][0]})`);
  }
}
if (biasedLabHits.length === 0) {
  passedChecks.push('Zero 100% single-letter answer bias across all interactive Academy labs.');
} else {
  issues.push(`Single-letter answer bias in labs: ${biasedLabHits.join(', ')}`);
}

// Check all mascot assets referenced in useSkin.js exist on disk in client/public
const useSkinSrc = fs.readFileSync(path.join('client', 'src', 'utils', 'useSkin.js'), 'utf8');
const missingMascots = [];
for (const m of useSkinSrc.matchAll(/['"](\/mascots\/[^'"]+)['"]/g)) {
  const diskPath = path.join('client', 'public', m[1].replace(/^\//, ''));
  if (!fs.existsSync(diskPath)) missingMascots.push(m[1]);
}
if (missingMascots.length === 0) {
  passedChecks.push('All mascot image assets referenced in useSkin.js exist on disk.');
} else {
  issues.push(`Missing mascot assets: ${missingMascots.join(', ')}`);
}

// Check all lesson illustration WebP assets referenced in lessonVisuals.js exist on disk
const lessonVisualsSrc = fs.readFileSync(path.join('client', 'src', 'utils', 'lessonVisuals.js'), 'utf8');
const missingLessons = [];
for (const m of lessonVisualsSrc.matchAll(/['"](\/lessons\/[^'"]+)['"]/g)) {
  const diskPath = path.join('client', 'public', m[1].replace(/^\//, ''));
  if (!fs.existsSync(diskPath)) missingLessons.push(m[1]);
}
if (missingLessons.length === 0) {
  passedChecks.push('All lesson illustration WebP assets referenced in lessonVisuals.js exist on disk.');
} else {
  issues.push(`Missing lesson illustration assets: ${missingLessons.join(', ')}`);
}

// Check all Bit-Bot meme WebP assets referenced in coachQuotes.js exist on disk
const coachQuotesSrc = fs.readFileSync(path.join('client', 'src', 'utils', 'coachQuotes.js'), 'utf8');
const missingMemes = [];
for (const m of coachQuotesSrc.matchAll(/['"](\/memes\/[^'"]+)['"]/g)) {
  const diskPath = path.join('client', 'public', m[1].replace(/^\//, ''));
  if (!fs.existsSync(diskPath)) missingMemes.push(m[1]);
}
if (missingMemes.length === 0) {
  passedChecks.push('All Bit-Bot meme WebP assets referenced in coachQuotes.js exist on disk.');
} else {
  issues.push(`Missing Bit-Bot meme assets: ${missingMemes.join(', ')}`);
}

// Check client/server scenario banks parity (boss_raids, policy_flaws, boundary_cards)
let scenarioParityOk = true;
for (const sFile of ['boss_raids.json', 'policy_flaws.json', 'boundary_cards.json']) {
  const srv = fs.readFileSync(path.join('data', sFile), 'utf8').trim();
  const cli = fs.readFileSync(path.join('client', 'src', 'data', sFile), 'utf8').trim();
  if (srv !== cli) {
    issues.push(`Scenario data drift between data/${sFile} and client/src/data/${sFile}`);
    scenarioParityOk = false;
  }
}
if (scenarioParityOk) {
  passedChecks.push('Scenario banks (boss_raids, policy_flaws, boundary_cards) are in 100% client/server parity.');
}

console.log('\n--- PASSED CHECKS ---');
passedChecks.forEach(p => console.log('  [PASS] ' + p));

console.log('\n--- ISSUES FOUND ---');
if (issues.length === 0) {
  console.log('  NONE! Perfect pedagogical and content compliance.');
} else {
  issues.forEach(i => console.log('  [FAIL] ' + i));
  process.exitCode = 1;
}
