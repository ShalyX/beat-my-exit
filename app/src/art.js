const svg = (vb, content, c = '', label = '') =>
  `<svg class="${c}" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${content}</svg>`;
const use = (id, transform = '') => `<use href="#${id}" transform="${transform}"/>`;
const heads = { Timi: 'tim', Dami: 'dam', Kenny: 'ken', Zee: 'zee', You: 'you' };
const shades = { Timi: '#98c5ff', Dami: '#ffbb54', Kenny: '#b2dcb6', Zee: '#fc9fb4', You: '#f4b8a0' };
const face = (n, c = '') =>
  svg(
    '-6 -3 255 255',
    `<rect x="-6" y="-3" width="255" height="255" fill="${shades[n]}"/>${use(heads[n])}`,
    'face ' + c,
  );
const group = () => svg('0 0 100 100', use('group'), 'group');
const lol = () => svg('-2 -2 104 104', use('laughing'), 'laughicon');
const arrow = svg(
  '0 0 24 24',
  '<path d="M3 12H21M13 4L21 12 13 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>',
  'arrow',
);
const undo = svg(
  '0 0 24 24',
  '<path d="M3 5V11H9M3 11A9 9 0 1 1 6 19M12 7V12L16 14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>',
  'undo',
);
const fwd = svg(
  '0 0 24 24',
  '<path d="M3 20Q6 13 15 14V19L23 10 15 2V7Q2 8 3 20Z" fill="currentColor"/>',
  'fwd',
);
const titleArt = `<g transform="rotate(-6 272 172) skewX(-7)"><g font-family="Anton, Impact, sans-serif" fill="#16131c"><text x="60" y="160" font-size="166" textLength="489" lengthAdjust="spacingAndGlyphs">BEAT MY</text><text x="102" y="344" font-size="204" textLength="427" lengthAdjust="spacingAndGlyphs">EXIT</text></g><g color="#f33225" transform="translate(45 130) scale(5.44 5.92) rotate(-1 50 20)">${use('redpen')}</g><path d="M48 177L7 160 18 182 48 184M49 203L13 212 18 224Z M554 132L595 100 580 135Z M555 145L602 139 586 155Z" fill="#171422"/></g>`;
const duo = `<g transform="translate(291 52) rotate(10 142 146) scale(1.25)">${use('dam')}</g><g transform="translate(9 76) rotate(-9 132 138) scale(1.36)">${use('tim')}</g><g transform="translate(272 308) rotate(13) scale(1.35)">${use('cell')}</g><g stroke="#15121d" fill="#fffce8" stroke-width="3" stroke-linejoin="round"><path d="M15 140L-7 100 5 95 7 67 24 126Z"/><path d="M323 120L344 70 321 77 307 116Z M327 135L353 114 362 126Z M583 268L624 244 623 263Z"/></g><g fill="#12121e"><path d="M607 181L632 159 622 178 598 189M599 194L635 191 629 201 598 200M18 183L-23 168 7 184Z"/></g>${use('glint', 'translate(562 52) scale(1.5)')}${use('glint', 'translate(43 70) scale(1.3)')}`;
function poster() {
  return (
    `<aside class="cover" aria-label="Timi asks Dami not to send this to the group"><div class="coverart">` +
    svg(
      '0 0 620 800',
      `<path d="M-140 201L331 509 -102 382 -14 433 -241 469 243 562 -35 668 425 596 690 759 709 551 794 438 485 513 803 236 396 446 332 36 217 404Z" opacity=".48" fill="#fff1ae"/>${use('glint', 'translate(567 210) scale(1.6)')}${use('glint', 'translate(54 306) scale(1.6)')}<g transform="translate(37 38) scale(.91 .892)">${titleArt}</g><g transform="translate(-8 315)">${duo}</g><g transform="translate(44 674) rotate(-4 170 45)"><path d="M11 8Q52 -2 158 2L182 -22 197 3Q308 2 371 8L366 94 7 96Z" fill="#17141f" transform="translate(5 6)"/><path d="M11 8Q52 -2 158 2L182 -22 197 3Q308 2 371 8L366 94 7 96Z" fill="#fffae7" stroke="#17141f" stroke-width="4"/><text font-family="DM,Arial" font-weight="700" font-size="29" fill="#18131b" text-anchor="middle" x="189" y="43">Abeg don’t send this<tspan x="189" dy="33">to the group.</tspan></text></g>`,
      'tallart',
    ) +
    svg(
      '0 0 720 296',
      `<g transform="translate(17 15) scale(.56 .536)">${titleArt}</g><g transform="translate(322 -8) scale(.627)">${duo}</g><g transform="translate(24 226) rotate(-2)"><path d="M0 0 H330L365 -14 352 0H438V55H0Z" fill="#18141e" transform="translate(4 4)"/><path d="M0 0 H330L365 -14 352 0H438V55H0Z" fill="#fff9e7" stroke="#18141e" stroke-width="4"/><text x="15" y="36" font-family="DM,Arial" textLength="407" lengthAdjust="spacingAndGlyphs" font-size="26" font-weight="700">Abeg don’t send this to the group.</text></g>`,
      'shortart',
    ) +
    `</div></aside>`
  );
}
const mark = () =>
  `<span class="tinylogo">BEAT MY <span>EXIT${svg('0 0 100 42', use('redpen'), 'logoRing')}</span></span>`;
function oldPhoto() {
  return `<div class="old">${svg(
    '0 0 446 180',
    `<g class="lines" fill="none" stroke="currentColor" opacity=".17" stroke-width="1"><path d="M0 36H446M0 72H446M0 108H446M0 144H446M37 0V180M74 0V180M111 0V180M148 0V180M185 0V180M222 0V180M259 0V180M296 0V180M333 0V180M370 0V180M407 0V180"/></g><path d="M-4 154 7 150 15 157 30 141 44 144 57 126 64 139 78 131 89 133 99 124 112 116 126 125 135 126 145 102 154 109 164 99 169 105 180 89 188 101 192 112 201 100 211 100 222 84 231 90 244 63 251 76 264 67 271 54 284 70 292 61 307 40 316 53 322 45 335 18 345 50 352 48 360 82 372 72 381 94 387 92 398 103 415 88 423 103 438 79 451 83" stroke="var(--price)" stroke-linejoin="round" fill="none" stroke-width="4.3"/>
<g fill="var(--fg)" stroke="none" font-size="16" font-weight="700"><text x="19" y="87">Timi sold</text><path d="M94 83Q109 87 111 105L106 99 112 109 117 99" fill="none" stroke="var(--fg)" stroke-width="2.2"/><circle cx="112" cy="116" r="6" stroke="var(--photo)" stroke-width="2"/></g>
<g fill="var(--pennote)" font-family="Note,cursive" font-size="27" font-weight="700"><text x="21" y="42" textLength="245" lengthAdjust="spacingAndGlyphs" transform="rotate(-3 21 42)">You should’ve sold here, babe.</text><text x="231" y="160" transform="rotate(-4 231 160)">Hope this helps</text><path d="M394 139C392 127 375 130 380 143L395 155Q412 139 407 132 401 126 394 139Z"/><path d="M274 26Q287 19 303 21L296 16M304 21L295 26" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.8" style="color:var(--pen)"/></g><g transform="translate(303 2) scale(.68 1.05) rotate(-6 50 20)" color="var(--pen)">${use('redpen')}</g>`,
    'photo',
    'Old screenshot. Timi sold early. Ada circled the peak: You should’ve sold here, babe. Hope this helps ❤️',
  )}</div>`;
}
export { svg, use, heads, shades, face, group, lol, arrow, undo, fwd, poster, mark, oldPhoto };
