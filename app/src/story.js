import { svg, use, face, group, lol, arrow, undo, fwd, poster, mark, oldPhoto } from './art.js';
import { openDialog, homeLink } from './ui.js';
const talk = [
  ['Timi', 'Dami.'],
  ['Dami', 'I needed a second opinion.'],
  ['Zee', 'Your babe is carrying this whole group 😭'],
  ['Kenny', 'Dami weren’t you the one telling him to sell?'],
  ['Dami', 'I said sell SOME.'],
];
const line = ([n, t]) =>
  `<div class="line" data-name="${n}">${face(n)}<div><b>${n}</b> <span>${t}</span></div></div>`;
const title = `<h1 class="sr">Beat My Exit</h1>`;
const beforeBtn = `<button id="before" aria-label="2 min earlier: read the private exchange">${undo}<span>2 min earlier</span></button>`;
const groupBar = () =>
  `<div class="groupbar">${group()}<div><h2>Financial Freedom By Friday</h2><p>Story mode · 4 fictional friends + you</p></div>${beforeBtn}</div>`;
const foot = `<div class="foot">30-second game <i></i> Real chart, no real trades</div>`;
export function story() {
  return `<div class="opening">${title}${poster()}<section class="thread"><div class="inside">${groupBar()}<div class="chatgrid"><div class="fo"><div class="from">${face('Dami')} <b>Dami</b> ${fwd} Forwarded Timi’s chat with Ada</div>${oldPhoto()}</div><div class="talk">${talk.map(line).join('')}</div></div>${__ONLINE__ ? `<div class="choices"><a class="friends-link" id="friends" href="/new"><span class="duo" aria-hidden="true">${face("Zee")}${face("Kenny")}</span><span class="invite-title">Challenge your friends<small>2–5 players · Share a link</small></span>${arrow}</a><button class="primary react" id="laugh">${lol()}<span>Laugh at Timi</span><small>Play solo</small></button></div>` : `<div class="reactrow"><button class="primary react" id="laugh" aria-label="Laugh at Timi’s screenshot, react with tears of joy">${lol()}<span>Laugh at Timi</span>${arrow}</button></div>`}${foot}</div></section></div>`;
}
export function dare(practice = false) {
  return `<div class="callout"><section class="take"><div class="challenger">${mark()}${svg('-22 -13 291 333', `${use('determined', 'translate(-5 8) rotate(-5 110 150)')}${use('glint', 'translate(11 60) scale(1.5)')}<path d="M224 107L249 83 241 108Z M225 119L267 115 250 131Z" fill="#15131a"/>`, 'look')}<div class="reacted">${lol()}${practice ? 'Practice' : 'You reacted'}</div></div><div class="callcopy"><div class="sender">${face('Timi')}<b>Timi</b></div><p>${practice ? 'Same chart. Oya, try again.' : 'Oya. Fresh chart. Everybody play.'}</p><h1 tabindex="-1"><em>@You</em> ${practice ? 'You know the ending now.' : 'don’t remove that laugh. Enter.'}</h1><div class="rule">Same chart. 30 seconds. Sell once.<br><b>Whoever sells highest wins.</b><br><small>No tap? You get the closing price.</small></div><button id="enter" class="primary">${practice ? 'Start 30s practice' : 'Start 30s challenge'} ${arrow}</button><div class="foot">Story opponents <i></i> Points only</div>${homeLink}</div></section></div>`;
}
export function earlier() {
  openDialog(
    `<div class="dm"><h2>Two minutes earlier</h2><p class="sub">Private chat · Timi &amp; Dami</p>${oldPhoto()}${line(['Timi', 'Bro be honest. Did I sell too early?'])}${line(['Timi', "Abeg don't send this to the group."])}${line(['Dami', 'What kind of person do you think I am?'])}<button id="close" class="primary">Back to the group ${arrow}</button></div>`,
  );
}
