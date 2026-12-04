// Bit-Bot SFW Accessibility Meme & Reaction Library
// Strictly SFW, workplace-friendly accessibility & dev humor paired with original Bit-Bot meme artwork.

export const A11Y_MEMES = {
  // Correct Reaction Memes
  'success-fist': {
    id: 'success-fist',
    title: 'Success Bit-Bot',
    image: '/memes/meme-success-fist.webp',
    alt: 'Bit-Bot robot mascot pumping its fist triumphantly on a sunny retro pixel beach in a classic Success Kid meme pose.'
  },
  'drake-approve': {
    id: 'drake-approve',
    title: 'Approve vs. Reject',
    image: '/memes/meme-drake-approve.webp',
    alt: 'Two-panel meme of Bit-Bot robot mascot: top panel turning away with a hand raised in rejection, bottom panel smiling and pointing approvingly.'
  },
  'expanding-brain': {
    id: 'expanding-brain',
    title: 'Galaxy Brain A11y',
    image: '/memes/meme-expanding-brain.webp',
    alt: 'Bit-Bot robot mascot glowing with a cosmic galaxy brain aura and starry sparkles symbolizing peak accessibility enlightenment.'
  },
  'sunglasses-deal': {
    id: 'sunglasses-deal',
    title: 'WCAG AAA Cool',
    image: '/memes/meme-sunglasses-deal.webp',
    alt: 'Bit-Bot robot mascot wearing pixelated black Deal With It sunglasses and holding a glowing WCAG AAA compliance shield.'
  },

  // Incorrect Reaction Memes
  'surprised-mascot': {
    id: 'surprised-mascot',
    title: 'Surprised Bit-Bot',
    image: '/memes/meme-surprised-mascot.webp',
    alt: 'Close-up of Bit-Bot robot mascot with wide shocked digital eyes and a tiny open mouth in a classic Surprised Pikachu reaction.'
  },
  'this-is-fine': {
    id: 'this-is-fine',
    title: 'This Is Fine',
    image: '/memes/meme-this-is-fine.webp',
    alt: 'Bit-Bot robot mascot wearing a tiny bowler hat and calmly sipping coffee at a desk while comic sparks labeled div pop around the room.'
  },
  'two-buttons': {
    id: 'two-buttons',
    title: 'Two Red Buttons',
    image: '/memes/meme-two-buttons.webp',
    alt: 'Bit-Bot robot mascot sweating nervously and wiping its forehead while trying to choose between two giant red console buttons.'
  },
  'bad-luck-audit': {
    id: 'bad-luck-audit',
    title: 'Bad Luck Audit',
    image: '/memes/meme-bad-luck-audit.webp',
    alt: 'Bit-Bot robot mascot wearing a knitted plaid sweater vest with an awkward retro school-portrait smile in a Bad Luck Brian meme pose.'
  }
};

export const COACH_CORRECT_QUOTES = [
  {
    name: 'Native HTML Supremacy',
    topic: 'Semantic Markup',
    memeId: 'drake-approve',
    quote: 'Writing a 200-line clickable <div>: nah. Using a native <button type="button">: immaculate.'
  },
  {
    name: 'Zero Automated Flags',
    topic: 'Audit Victory',
    memeId: 'success-fist',
    quote: 'Ran the screen reader, keyboard, AND automated check on the first try — zero barriers found.'
  },
  {
    name: '7:1 Contrast Energy',
    topic: 'Visual Design',
    memeId: 'sunglasses-deal',
    quote: 'Your contrast ratio is so crisp you could read it from the parking lot in direct sunlight.'
  },
  {
    name: 'ARIA Rule #1',
    topic: 'WAI-ARIA',
    memeId: 'expanding-brain',
    quote: 'First rule of ARIA: do not use ARIA when native HTML already ships with the keyboard mechanics for free.'
  },
  {
    name: 'Tab Order Zen',
    topic: 'Keyboard UX',
    memeId: 'success-fist',
    quote: 'Hit Tab across the whole page without landing in the footer by mistake. Pure serenity.'
  },
  {
    name: 'Focus Ring Fashion',
    topic: 'WCAG 2.4.7',
    memeId: 'sunglasses-deal',
    quote: 'Kept the visible focus outline AND styled it to match the brand. Designers and keyboard users both applauded.'
  },
  {
    name: 'Skip Link Express',
    topic: 'Bypass Blocks',
    memeId: 'expanding-brain',
    quote: 'Skipped past a 48-link mega-menu in a single keypress. That is VIP express-lane engineering.'
  },
  {
    name: 'Alt Text Poetry',
    topic: 'WCAG 1.1.1',
    memeId: 'drake-approve',
    quote: 'alt="IMG_4829.jpg": absolutely not. Concise purpose-driven alt text (or alt="" for pure decor): chef’s kiss.'
  },
  {
    name: 'PDF Tag Tree Architect',
    topic: 'PDF/UA',
    memeId: 'expanding-brain',
    quote: 'Every decorative border marked as /Artifact and every table header rocking a proper scope. PAC checker is weeping tears of joy.'
  },
  {
    name: 'Live Region Diplomacy',
    topic: 'WCAG 4.1.3',
    memeId: 'drake-approve',
    quote: 'Slapping role="alert" on a subtle save toast: chaos. Using aria-live="polite" with role="status": civilized.'
  },
  {
    name: 'Target Size Champion',
    topic: 'WCAG 2.5.8',
    memeId: 'sunglasses-deal',
    quote: 'At least 24×24 CSS px — and you went all the way to 44×44 px. Fat-finger typos do not stand a chance.'
  },
  {
    name: 'Reflow Survivor',
    topic: 'WCAG 1.4.10',
    memeId: 'success-fist',
    quote: 'Zoomed to 400% on a 320px viewport and not a single horizontal scrollbar dared to appear.'
  },
  {
    name: 'Heading Hierarchy Master',
    topic: 'Landmarks',
    memeId: 'expanding-brain',
    quote: 'H1 → H2 → H3 in clean semantic order instead of picking H4 just because the font looked cute.'
  },
  {
    name: 'Captions Always On',
    topic: 'Universal Design',
    memeId: 'success-fist',
    quote: 'Built captions for Deaf and hard-of-hearing users — and secretly rescued everyone watching videos in a loud airport.'
  },
  {
    name: 'Reduced Motion Respect',
    topic: 'Vestibular Safety',
    memeId: 'sunglasses-deal',
    quote: 'Honored prefers-reduced-motion so nobody gets motion sickness from a spinning hero carousel.'
  },
  {
    name: 'Curb-Cut Effect',
    topic: 'Universal Design',
    memeId: 'expanding-brain',
    quote: 'Designed a sidewalk curb cut for wheelchair users and accidentally made every parent with a stroller and traveler with luggage cheer.'
  },
  {
    name: 'Form Error Hero',
    topic: 'WCAG 3.3.1',
    memeId: 'drake-approve',
    quote: 'Highlighting an invalid field only with a faint red outline: nope. Clear text, icon, and programmatic link: legend.'
  },
  {
    name: 'Modal Escape Artist',
    topic: 'Focus Management',
    memeId: 'success-fist',
    quote: 'Trapped focus inside the dialog, closed it cleanly on Escape, and returned focus right back to the trigger button.'
  },
  {
    name: 'No CAPTCHA Torture',
    topic: 'WCAG 3.3.8',
    memeId: 'sunglasses-deal',
    quote: 'Didn’t force anyone to identify 9 blurry traffic lights just to sign in. Accessible Authentication unlocked.'
  },
  {
    name: 'IAAP Exam Energy',
    topic: 'Certification Ready',
    memeId: 'expanding-brain',
    quote: 'That answer was so clean the IAAP Body of Knowledge just asked for your autograph.'
  }
];

export const COACH_INCORRECT_QUOTES = [
  {
    name: 'Outline: None Incident',
    topic: 'Focus Visibility',
    memeId: 'surprised-mascot',
    quote: 'Removed outline: none because "the blue ring looked messy"… then acted shocked when keyboard users got lost in the void.'
  },
  {
    name: 'Div Soup Fire',
    topic: 'Semantic HTML',
    memeId: 'this-is-fine',
    quote: '47 nested <div> elements with onClick handlers and zero tabIndex. Everything is totally fine.'
  },
  {
    name: 'Two Red Buttons',
    topic: 'Distractor Trap',
    memeId: 'two-buttons',
    quote: 'Staring at two answers that both sound like official W3C prose until the timer hits 0:01.'
  },
  {
    name: 'Bad Luck Overlay',
    topic: 'Remediation Myth',
    memeId: 'bad-luck-audit',
    quote: 'Installed a one-line "accessibility overlay" widget on Friday. Still got 94 audit findings on Monday.'
  },
  {
    name: 'Light Gray On White',
    topic: 'Color Contrast',
    memeId: 'surprised-mascot',
    quote: 'Shipped #CCCCCC text on a #FFFFFF background and wondered why nobody could read the Terms of Service.'
  },
  {
    name: 'Click Here Mystery',
    topic: 'WCAG 2.4.4',
    memeId: 'two-buttons',
    quote: 'Screen reader link list: "Click here", "Click here", "Read more", "Click here". Good luck picking the right one!'
  },
  {
    name: 'Keyboard Trap',
    topic: 'WCAG 2.1.2',
    memeId: 'this-is-fine',
    quote: 'Tabbed into the custom date-picker widget in 2024. Still living inside the calendar popup today.'
  },
  {
    name: 'Auto-Play Surprise',
    topic: 'WCAG 1.4.2',
    memeId: 'surprised-mascot',
    quote: 'Auto-played a loud background video with no pause button in an open-plan office. Instant chaos.'
  },
  {
    name: 'Scanned PDF Plot Twist',
    topic: 'Document A11y',
    memeId: 'bad-luck-audit',
    quote: 'Exported a 40-page brochure as a flat scanned JPEG inside a PDF. Screen reader proudly announced: "Blank page."'
  },
  {
    name: 'Placeholder Disappearing Act',
    topic: 'Form Labels',
    memeId: 'surprised-mascot',
    quote: 'Used placeholder text instead of a <label>. Typed one letter and instantly forgot what the input was asking for.'
  },
  {
    name: 'Hover-Only Tooltip',
    topic: 'Pointer Parity',
    memeId: 'bad-luck-audit',
    quote: 'Hid the only explanation inside a CSS :hover tooltip. Keyboard and touch users never even knew it existed.'
  },
  {
    name: 'Positive TabIndex Chaos',
    topic: 'Focus Order',
    memeId: 'this-is-fine',
    quote: 'Added tabindex="7" to fix one button and accidentally turned keyboard navigation into a game of Snakes & Ladders.'
  },
  {
    name: 'ARIA Overload',
    topic: 'WAI-ARIA',
    memeId: 'two-buttons',
    quote: 'Put role="button", role="link", AND aria-hidden="true" on the same focusable element. Assistive tech needs a coffee break.'
  },
  {
    name: 'Heading Jump Scare',
    topic: 'Structure',
    memeId: 'surprised-mascot',
    quote: 'Jumped straight from <h1> to <h5> because "h5 matched the mockup font size." Screen reader users are baffled.'
  },
  {
    name: 'Red Means Error Only',
    topic: 'WCAG 1.4.1',
    memeId: 'bad-luck-audit',
    quote: 'Signaled required fields using ONLY red text. Forgot that 8% of men have red-green color vision deficiency.'
  },
  {
    name: 'Fixed Pixel Font',
    topic: 'Text Resize',
    memeId: 'this-is-fine',
    quote: 'Locked every container height to 32px with overflow: hidden. At 200% zoom, half the text went to another dimension.'
  },
  {
    name: 'Missing Lang Attribute',
    topic: 'WCAG 3.1.1',
    memeId: 'surprised-mascot',
    quote: 'Forgot <html lang="en"> so the screen reader decided to pronounce the entire dashboard with a surprise French accent.'
  },
  {
    name: 'Alt="Image of Image"',
    topic: 'Alt Text',
    memeId: 'bad-luck-audit',
    quote: 'Wrote alt="Graphic image photo picture of a chart" without ever explaining what the chart actually says.'
  },
  {
    name: 'Table Layout Throwback',
    topic: 'Semantics',
    memeId: 'this-is-fine',
    quote: 'Used a 12-column HTML <table> for page layout in 2026. Screen reader is still announcing "Row 4, Column 9" for the navbar.'
  },
  {
    name: 'Sneaky Distractor',
    topic: 'Exam Strategy',
    memeId: 'two-buttons',
    quote: 'Read the first half of the question, picked fast, and missed the word "EXCEPT" at the very end. Shake it off — next one is yours!'
  }
];

function hydrateMemeQuote(item) {
  const meme = A11Y_MEMES[item.memeId] || A11Y_MEMES['success-fist'];
  return {
    ...item,
    badgeId: item.memeId,
    memeTitle: meme.title,
    memeImage: meme.image,
    memeAlt: meme.alt,
    author: 'Bit-Bot Meme Desk',
    role: meme.title,
    avatarIcon: '🤖',
    coach: 'Bit-Bot'
  };
}

/**
 * Returns a random SFW Bit-Bot A11y meme & punchline based on whether the answer was correct or incorrect.
 * Optionally avoids repeating the currently displayed meme.
 * @param {boolean} isCorrect
 * @param {string|null} [currentName]
 */
export function getRandomCoachQuote(isCorrect, currentName = null) {
  const list = isCorrect ? COACH_CORRECT_QUOTES : COACH_INCORRECT_QUOTES;
  const filtered = currentName && list.length > 1
    ? list.filter((q) => q.name !== currentName)
    : list;
  const pick = filtered[Math.floor(Math.random() * filtered.length)] || list[0];
  return hydrateMemeQuote(pick);
}
