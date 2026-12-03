// Maps all 55 IAAP Academy modules (CPACC, WAS, ADS) to bespoke 16:9 WebP educational illustrations
// stored in client/public/lessons/*.webp with rich WCAG 1.1.1 alt text and study captions.

export const LESSON_ILLUSTRATIONS = {
  disabilityModels: {
    src: '/lessons/lesson-disability-models.webp',
    alt: 'Split-panel illustration comparing the Medical Model—depicted as steep stairs leading to a locked door—against the Social Model, where a wheelchair user rolls smoothly up an integrated ramp with curb cuts into automatic glass doors surrounded by inclusive access icons.',
    caption: 'Medical vs. Social Model: Removing environmental and design barriers unlocks equal participation.'
  },
  assistiveTech: {
    src: '/lessons/lesson-assistive-tech.webp',
    alt: 'Isometric modern accessible workstation showing a refreshable Braille display, tactile switch access button, screen reader speech waveform with headphones, monitor-mounted eye-tracking bar, and an ergonomic split keyboard.',
    caption: 'Assistive Technology Ecosystem: Screen readers, Braille displays, switches, and eye-tracking empower diverse workflows.'
  },
  universalDesign: {
    src: '/lessons/lesson-universal-design.webp',
    alt: 'Modern flat-vector public plaza featuring a wide gentle curb-cut ramp shared simultaneously by a wheelchair user, a parent pushing a stroller, a traveler with rolling luggage, and a cyclist.',
    caption: 'Universal Design & the Curb-Cut Effect: Designing for accessibility improves usability for everyone.'
  },
  wcagPour: {
    src: '/lessons/lesson-wcag-pour.webp',
    alt: 'Four glowing isometric tiles representing the WCAG 2.2 POUR principles: Perceivable (eye and color contrast swatch), Operable (Tab keycap and focus ring), Understandable (open guide and clean UI card), and Robust (semantic HTML button and nav tags).',
    caption: 'WCAG 2.2 POUR Architecture: Perceivable, Operable, Understandable, and Robust foundations.'
  },
  ariaSemantics: {
    src: '/lessons/lesson-aria-semantics.webp',
    alt: 'Side-by-side vector diagram of an HTML5 DOM tree with semantic landmarks (header, nav, main, button with glowing focus ring) bridged via a screen-reader audio waveform to the parallel Accessibility Tree.',
    caption: 'DOM to Accessibility Tree: Semantic HTML landmarks, ARIA roles, and keyboard focus bridge UI to assistive technology.'
  },
  globalLaws: {
    src: '/lessons/lesson-global-laws.webp',
    alt: 'Stylized globe connected by luminous bridges to four circular medallions showing legal scales of justice, a compliance shield, a procurement checklist, and an accessible building with a ramp.',
    caption: 'Global Accessibility Governance: Aligning ADA, Section 508, EAA, EN 301 549, and organizational procurement.'
  },
  pdfTagTree: {
    src: '/lessons/lesson-pdf-tag-tree.webp',
    alt: 'Translucent PDF document page splitting via numbered reading-order arrows into structured H1, P, Figure with ALT badge, and Table semantic tag nodes leading to a verified compliance checkmark.',
    caption: 'PDF/UA-1 Structure & Tag Trees: Logical reading order, semantic tags, and verified alt-text nodes.'
  },
  docWorkflow: {
    src: '/lessons/lesson-doc-workflow.webp',
    alt: 'Accessible document workflow connecting word processor, slide deck, and spreadsheet icons through color-contrast glasses and an accessibility checker radar to Braille/audio output and a verified accessible document package.',
    caption: 'Born-Accessible Document Workflow: Shift-left Office authoring, contrast checks, and Matterhorn validation.'
  }
};

export function getLessonVisualForModule(mod) {
  if (!mod) return LESSON_ILLUSTRATIONS.wcagPour;
  const cert = String(mod.cert || '').toUpperCase();
  const id = String(mod.id || '').toLowerCase();
  const title = String(mod.title || '').toLowerCase();
  const domain = String(mod.domain || '').toLowerCase();

  if (cert === 'ADS') {
    if (
      id.includes('tag') ||
      id.includes('pdf') ||
      id.includes('table') ||
      id.includes('order') ||
      id.includes('ocr') ||
      title.includes('pdf') ||
      title.includes('tag') ||
      title.includes('structure') ||
      title.includes('reading order') ||
      title.includes('table')
    ) {
      return LESSON_ILLUSTRATIONS.pdfTagTree;
    }
    if (title.includes('law') || title.includes('policy') || title.includes('govern') || title.includes('procure') || domain.includes('5')) {
      return LESSON_ILLUSTRATIONS.globalLaws;
    }
    return LESSON_ILLUSTRATIONS.docWorkflow;
  }

  if (cert === 'WAS') {
    if (
      title.includes('aria') ||
      title.includes('semantic') ||
      title.includes('keyboard') ||
      title.includes('focus') ||
      title.includes('widget') ||
      title.includes('form') ||
      title.includes('landmark') ||
      title.includes('live')
    ) {
      return LESSON_ILLUSTRATIONS.ariaSemantics;
    }
    if (title.includes('screen reader') || title.includes('assistive') || title.includes('mobile') || title.includes('media')) {
      return LESSON_ILLUSTRATIONS.assistiveTech;
    }
    if (title.includes('law') || title.includes('vpat') || title.includes('acr') || title.includes('procure') || title.includes('remediat') || domain.includes('3')) {
      return LESSON_ILLUSTRATIONS.globalLaws;
    }
    return LESSON_ILLUSTRATIONS.wcagPour;
  }

  // CPACC
  if (title.includes('model') || title.includes('theoretical') || title.includes('medical') || title.includes('social')) {
    return LESSON_ILLUSTRATIONS.disabilityModels;
  }
  if (
    title.includes('assistive') ||
    title.includes('disabilit') ||
    title.includes('sensory') ||
    title.includes('motor') ||
    title.includes('cognitive') ||
    title.includes('etiquette') ||
    domain.includes('1')
  ) {
    return LESSON_ILLUSTRATIONS.assistiveTech;
  }
  if (title.includes('wcag') || title.includes('pour') || title.includes('web')) {
    return LESSON_ILLUSTRATIONS.wcagPour;
  }
  if (title.includes('universal') || title.includes('udl') || title.includes('built') || title.includes('usability') || domain.includes('2')) {
    return LESSON_ILLUSTRATIONS.universalDesign;
  }
  return LESSON_ILLUSTRATIONS.globalLaws;
}
