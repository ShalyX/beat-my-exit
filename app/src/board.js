import { group, face, mark, lol, arrow } from './art.js';
import { homeLink, friendsLink } from './ui.js';
import { cast, grade, points, rankLabel } from './round.js';

export const timeLabel = (tick) => `0:${String(30 - tick).padStart(2, '0')}`;
const topLine = () =>
  `<div class="topline">${mark()}<div class="tableName">${group()}<b>Financial Freedom By Friday</b></div><div class="mode">Story round</div></div>`;
const stack = () => `<div class="stack">${cast.map((c) => face(c[0])).join('')}</div>`;
export function statusText({ sold, quotes }) {
  return sold === null
    ? `<span class="invisibleScore">${stack()}<span>4 exits hidden</span></span>`
    : `<span class="tagged">Your exit <b>${points(quotes[sold])}</b> at ${sold}s</span>`;
}
export function decision({ sold }) {
  return sold === null
    ? `<button class="primary" id="sell">I’D SELL HERE</button><p class="foot">One tap. Highest exit wins. No tap sells at 30s.</p>`
    : `<button class="primary" id="skip">See how it ends ${arrow}</button><p class="foot">Your exit is locked. Only the chart keeps moving.</p>`;
}
export function live(round) {
  const { tick, quotes } = round;
  return `<div class="stage live">${topLine()}<section class="sheet"><h1 class="sr" tabindex="-1">One tap to sell. Highest exit wins.</h1><div class="hud"><div class="score"><span>${__ONLINE__ ? 'NOAH/SOL · Story' : 'Current price'}</span><div><strong id="points" aria-live="off">${points(quotes[tick])}</strong> <b>pts</b></div></div><div class="timer"><span>Time left</span><div id="clock" role="timer">${timeLabel(tick)}</div></div></div><div class="chart" id="plot"></div><div class="seal" role="status">${statusText(round)}</div><div class="decide">${decision(round)}</div><span class="sr" id="update" aria-live="polite"></span></section></div>`;
}
function sourceLine() {
  return `<div class="provenance">NOAH/SOL · GeckoTerminal · 17 Dec 2026<br>13:29–13:59 UTC · 1 min per second · Points, not trades</div>`;
}
function standings({ all }) {
  return `<ol class="standings" aria-label="Exits, highest first">${all.map(({ name, t, q }, i) => `<li class="${name === 'You' ? 'me' : ''}" data-entry="${name}"><span class="place">${1 + all.findIndex((p) => p.q === q)}</span>${face(name)}<strong>${name}</strong><time datetime="PT${t}S">${t}s</time><b>${points(q)}</b></li>`).join('')}</ol>`;
}
function comeback({ last }) {
  if (last === 'Dami')
    return `<div class="reply">${face('Dami')}<div><span>Dami · Private message</span><p>Bro abeg don't send this one to the group.</p></div></div>`;
  if (last === 'You')
    return `<div class="reply">${face('Timi')}<div><span>Timi · Group chat</span><p>Reacted ${lol()} to your exit.</p></div></div>`;
  return `<div class="reply">${group()}<div><span>Financial Freedom By Friday</span><p>Oya, who wants another round?</p></div></div>`;
}
export function finished(round) {
  const { sold, auto, quotes } = round,
    result = grade(round),
    { rank, unique, pair, margin } = result;
  return `<div class="stage done">${topLine()}<section class="sheet"><div class="ending"><div class="evidence"><div class="rankline">${rankLabel(rank, unique)}${auto ? ' · Sold automatically at 30s' : ` · You sold at ${sold}s`}</div><h1 tabindex="-1">${pair}</h1><p class="delta">${margin === 0 ? 'Both out at ' + points(quotes[sold]) + ' points.' : `You sold ${Math.abs(margin) === 100 ? '1 point' : (Math.abs(margin) / 100).toFixed(2) + ' points'} ${margin > 0 ? 'above' : 'below'} him.`}</p><div id="plot" class="chart"></div>${sourceLine()}</div><div class="scoreboard"><div class="columnlabels"><b>The group</b><span>Exit</span><span>Points</span></div>${standings(result)}${comeback(result)}<button class="primary" id="preview">Get a second opinion ${arrow}</button><div class="return"><button class="quiet" id="again">Practise the same chart</button>${homeLink}</div>${friendsLink}</div></div></section></div>`;
}
