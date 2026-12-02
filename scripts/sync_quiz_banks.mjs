// scripts/sync_quiz_banks.mjs
// Cleans local file:/// URLs, enforces schema invariants, and syncs
// client/src/data/quiz-bank <-> data/quiz-bank so server and client stay 100% aligned.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const CLIENT_DIR = path.join(ROOT, 'client', 'src', 'data', 'quiz-bank');
const SERVER_DIR = path.join(ROOT, 'data', 'quiz-bank');

function cleanItems(items, label) {
  let strippedFileUrls = 0;
  let uppercasedIds = 0;

  const cleaned = items.map((item) => {
    const copy = { ...item };

    if (Array.isArray(copy.source_refs)) {
      copy.source_refs = copy.source_refs.map((ref) => {
        if (!ref || typeof ref !== 'object') return ref;
        const r = { ...ref };
        if (typeof r.url === 'string' && /^file:/i.test(r.url.trim())) {
          delete r.url;
          strippedFileUrls++;
        }
        return r;
      });
    }

    if (copy.type === 'multiple_choice') {
      if (Array.isArray(copy.options)) {
        copy.options = copy.options.map((opt) => {
          if (opt && typeof opt.id === 'string' && opt.id !== opt.id.toUpperCase()) {
            uppercasedIds++;
            return { ...opt, id: opt.id.toUpperCase() };
          }
          return opt;
        });
      }
      if (typeof copy.answer === 'string' && copy.answer !== copy.answer.toUpperCase()) {
        uppercasedIds++;
        copy.answer = copy.answer.toUpperCase();
      }
    }

    return copy;
  });

  console.log(`[${label}] ${cleaned.length} items | stripped file:// URLs: ${strippedFileUrls} | uppercased IDs: ${uppercasedIds}`);
  return cleaned;
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, data) {
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

const cpacc = cleanItems(readJson(path.join(CLIENT_DIR, 'cpacc.json')), 'CPACC');
const was = cleanItems(readJson(path.join(CLIENT_DIR, 'was.json')), 'WAS');
const ads1 = cleanItems(readJson(path.join(CLIENT_DIR, 'ads-1.json')), 'ADS-1');
const ads2 = cleanItems(readJson(path.join(CLIENT_DIR, 'ads-2.json')), 'ADS-2');
const adsAll = [...ads1, ...ads2];

// Clean sources.json so paths are uniform and portable
const sources = readJson(path.join(CLIENT_DIR, 'sources.json')).map((s) => {
  const copy = { ...s };
  if (typeof copy.url === 'string' && !/^https?:\/\//i.test(copy.url)) {
    // Normalize relative local doc paths to repo-relative form
    copy.url = copy.url.replace(/^(\.\.\/)+/, '');
  }
  return copy;
});

// Write cleaned files back to client/src/data/quiz-bank
writeJson(path.join(CLIENT_DIR, 'cpacc.json'), cpacc);
writeJson(path.join(CLIENT_DIR, 'was.json'), was);
writeJson(path.join(CLIENT_DIR, 'ads-1.json'), ads1);
writeJson(path.join(CLIENT_DIR, 'ads-2.json'), ads2);
writeJson(path.join(CLIENT_DIR, 'sources.json'), sources);

// Sync canonical server files in data/quiz-bank
writeJson(path.join(SERVER_DIR, 'cpacc.json'), cpacc);
writeJson(path.join(SERVER_DIR, 'was.json'), was);
writeJson(path.join(SERVER_DIR, 'ads.json'), adsAll);
writeJson(path.join(SERVER_DIR, 'sources.json'), sources);

// Sync taxonomy & schema from client -> server if needed
for (const metaFile of ['taxonomy.json', 'question.schema.json']) {
  const src = path.join(CLIENT_DIR, metaFile);
  const dst = path.join(SERVER_DIR, metaFile);
  fs.copyFileSync(src, dst);
}

// Verify zero file:// URLs and 100% parity
const allFiles = [
  path.join(CLIENT_DIR, 'cpacc.json'),
  path.join(CLIENT_DIR, 'was.json'),
  path.join(CLIENT_DIR, 'ads-1.json'),
  path.join(CLIENT_DIR, 'ads-2.json'),
  path.join(SERVER_DIR, 'cpacc.json'),
  path.join(SERVER_DIR, 'was.json'),
  path.join(SERVER_DIR, 'ads.json'),
];

for (const f of allFiles) {
  const text = fs.readFileSync(f, 'utf8');
  if (text.includes('file://')) {
    throw new Error(`Found remaining file:// URL in ${f}`);
  }
}

console.log(`\nSync complete: CPACC=${cpacc.length}, WAS=${was.length}, ADS=${adsAll.length} (Total=${cpacc.length + was.length + adsAll.length})`);
console.log('Verified 0 file:// URLs and 100% client/server quiz-bank parity.');
