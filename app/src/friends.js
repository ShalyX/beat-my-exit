import {titleFor} from './titles.js';
import {soundState} from './sound.js';
import {seriesSummary} from './series-poster.js';
import { svg, use, mark, arrow, fwd } from './art.js';
import { display } from './ui.js';
import { points } from './round.js';
import { graph, avatar } from './group-chart.js';
import { groupPostcard } from './group-card.js';
import { outcome } from './group-outcome.js';

const $ = (selector) => document.querySelector(selector);
const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) => v.toString(16).padStart(2, '0')).join('');
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const route = location.pathname;
const play = /^\/play\/([a-f0-9]{32})$/.exec(route);
const id = play ? play[1] : null;
const nonce = fresh();
const invite = () => `${location.origin}/play/${id}`;
const back = '<a class="backtalk" href="/">Back to the story</a>';
const footer = `<p id="notice" role="status"></p>${back}`;
const field = '<label class="alias" for="nick">Your name in the group<input id="nick" name="name" required maxlength="12" autocomplete="off" placeholder="Nickname" pattern="[a-zA-Z0-9][a-zA-Z0-9_]{0,11}" aria-describedby="hint"></label><small id="hint">Up to 12 letters or numbers. No spaces.</small>';
const rules = v => v.mode==='gauntlet'
 ? '<p class="playrules"><b>Sell once per market.</b> The highest exit earns the most points. Ties share points. Win on total points after all three. No tap? You get the close.</p>'
 : '<p class="playrules">Same market. 30 seconds. Sell once.<br><b>Highest exit wins.</b> No tap? You get the close.</p>';
const localNote = !['localhost','127.0.0.1'].includes(location.hostname)?'':'<small class="local">Local test · Open the link in a private window on this computer to play as a friend.</small>';
const date = (value) => new Date(value).toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
const button = (name, text) => `<button class="primary" id="${name}">${text} ${arrow}</button>`;
const label = (text) => `<div class="forwarded">${fwd} ${text}</div>`;
const copyControl = () => `<div class="invitecopy"><button type="button" class="copy" id="copy">${fwd} Copy invite link</button><input hidden id="manual" aria-label="Copy this invite link" readonly><span role="status" id="copied"></span></div>`;

const art = () => svg('0 0 510 365', `<g transform="translate(213 36) rotate(9 123 125) scale(1.13)">${use('dam')}</g><g transform="translate(10 64) rotate(-9 110 155) scale(1.21)">${use('tim')}</g>${use('cell', 'translate(240 257) rotate(10) scale(1.18)')}${use('glint', 'translate(429 30) scale(1.55)')}${use('glint', 'translate(80 28) scale(1.4)')}<path fill="#fffaf0" stroke="#191521" stroke-width="3" d="M220 65L192 12 215 19 219 3 229 56Z M243 60 254 13 278 23 253 59Z"/>`, 'brawl');
const slip = (content, aside = 'Talk is cheap, abeg.') => `<section class="invite"><div class="paper"><div class="strip">${mark()}${art()}<span class="scribble">${aside}</span></div><div class="stub">${content}</div></div></section>`;
const top = (mode) => `<div class="topline">${mark()}<div class="mode">${mode}</div></div>`;

let current = null;
let timer = null;
let busy = false;
let refreshing = false;
let mutations = 0;
let saleInFlight = false;
let pendingSell = false;
let offline = false;
let observed = null;
let observer = null;

async function api(action = '', input) {
  const endpoint = '/api/games' + (id ? `/${id}` : '') + (action ? `/${action}` : '');
  const response = await fetch(endpoint, {
    cache: 'no-store',
    signal: AbortSignal.timeout(input ? 55000 : 7000),
    ...(input ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {}),
  });
  const value = await response.json();
  if (!response.ok) throw Object.assign(Error(value.error), { status: response.status });
  return value;
}

// The plot fills the real box, so one SVG unit is one CSS pixel at any width.
function draw(view = current) {
  const target = $('#plot');
  if (!target || !view || !Array.isArray(view.quotes)) return;
  const width = target.clientWidth, height = target.clientHeight;
  if (!width || !height) return;
  const selected = $('[data-market][aria-pressed="true"]');
  target.innerHTML = graph(selected ? playOf(view,Number(selected.dataset.market)) : view, width, height);
}

function observePlot() {
  const plot = $('#plot');
  if (!plot || plot === observed) return;
  if (typeof ResizeObserver === 'function') {
    if (!observer) observer = new ResizeObserver(() => draw(current));
    observer.disconnect();
    observer.observe(plot);
  }
  observed = plot;
}

function compose() {
  display(slip(`${label('Group challenge')}<h1 tabindex="-1">Who talks <br>the most?</h1><form id="setup"><fieldset class="formats"><legend>Pick your game</legend><div class="sizepick"><label><input type="radio" name="mode" value="quick" checked><span>Quick Match<small>1 market · 30s</small></span></label><label><input type="radio" name="mode" value="gauntlet"><span>The Gauntlet<small>3 markets · 30s each</small></span></label></div></fieldset>${field}<fieldset><legend>Players, including you</legend><div class="sizepick">${[2, 3, 4, 5].map((n) => `<label><input type="radio" name="size" value="${n}" ${n === 2 ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>${button('make', 'Make invite')}</form><small class="local">24 hours to play · Historical prices · No real trades</small>${footer}`));
}

function dare(name, wins) {
  return `<p class="dare"><b>👑 ${escape(name)} has won ${wins} games in a row.</b> Abeg, somebody humble this guy.</p>`;
}
function recognition(view) {
  const king=view.reputations?.find(r=>r.title==='king');
  const player=king && (view.series || view.rows).find(row=>row.seat===king.seat);
  const challenge=player ? dare(player.name, king.wins) : '';
  if ((view.series || view.rows).length<2) return '';
  return `${challenge}<details class="titles"><summary>How to earn a title</summary>
  <p>Play three games in a row through Rematch in the same browser. A Gauntlet counts as one game. For 💎 and 😭, do it in at least two of its three markets each time.</p>
  <p><b>👑 The Exit King</b> · Win outright each time. A tie breaks the run.</p>
  <p><b>💎 Diamond Hands</b> · Hold to the close after missing a price above both the start and the close.</p>
  <p><b>😭 The Liquidity Provider</b> · Tap Sell in the bottom 10% of the chart’s price range.</p>
  <p>Titles last while the run lasts. A fresh invite starts over.</p></details>`;
}
function named(view, row) {
  const title=titleFor(view,row);
  return escape(row.name)+(title?`<small class="earned">${escape(title)}</small>`:'');
}
function before(view) {
  const host = view.state === 'ready';
  display(slip(`${label(host ? `You + ${view.size - 1} ${view.size === 2 ? 'friend' : 'friends'}` : `${escape(view.host)} challenged you`)}<h1 tabindex="-1">${host ? 'Send it to <br>the group.' : 'Beat my exit.'}</h1><p class="gamekind">${view.mode==='gauntlet'?'The Gauntlet · 3 × 30s':'Quick Match · 30s'}</p>${view.defendingWins?dare(view.host,view.defendingWins):''}${rules(view)}${host ? copyControl() + localNote : ''}<form id="ready">${host ? '' : field}${button('start', view.mode==='gauntlet'?'Start market 1 of 3':'Start my 30 seconds')}</form><small class="local">${view.length===3?'Start all three by':'Join by'} ${date(view.deadline)} · Points only<br>Scores open after everyone finishes or time runs out.</small>${footer}`, host ? 'No spoilers, abeg.' : 'Oya, show us now.'));
}

function blocked(title, message, retry = false) {
  stopClock();
  display(slip(`${label('Group challenge')}<h1 tabindex="-1">${title}</h1><p class="playrules">${escape(message)}</p>${retry ? button('retry', 'Check again') : `<a class="primary" href="/new">Make a new invite ${arrow}</a>`}${footer}`, 'Abeg, check the link.'));
}

function status(view) {
  const locked = view.sold !== null;
  const price = points(view.quotes[locked ? view.sold : view.tick]);
  return locked
    ? `<span class="tagged">Your exit <b>${price}</b> at ${view.sold}s${view.auto && view.sold === 30 ? ' · auto' : ''}</span>`
    : `<span class="invisibleScore">${view.count}/${view.size} started · other exits hidden</span>`;
}

function active(view) {
  const locked = view.sold !== null;
  const waiting = view.state === 'waiting';
  const rest=view.state==='break';
  const price = points(view.quotes[locked ? view.sold : view.tick]);
  const action = rest ? `${button('next',`Start market ${view.leg+1} of 3`)}<p class="foot">Take a breath. The next clock is off.</p>` : locked || waiting
    ? `<div class="locked-panel" data-locked>${waiting ? 'Your 30 seconds are done.' : 'Exit locked. The chart keeps moving.'}</div>`
    : `${button('sell', 'I’D SELL HERE')}<p class="foot">One tap. No undo. Other exits stay hidden.</p>`;
  const waitInfo = waiting
    ? `<p class="foot"><span id="waitingCount">${view.count}/${view.size}</span> playing · Join cutoff ${date(view.deadline)}<br>No spoilers until the group closes.</p>${copyControl()}${back}`
    : '';
  display(`<div class="stage live group-live" ${locked ? 'data-locked' : ''}>${top(waiting ? 'Waiting for the group' : view.mode==='gauntlet'?`Gauntlet · ${view.leg}/3`:'Quick Match')}<section class="sheet" ${waiting ? 'id="wait"' : ''}><h1 class="sr" tabindex="-1">${rest?'Market complete. Start the next when ready.':waiting ? 'Your exit is locked. Waiting for the group.' : 'One tap to sell. Highest exit wins.'}</h1><div class="hud"><div class="score"><span><b class="market">${escape(view.pair)}</b> ${view.length>1?'· '+view.leg+'/3':''} ${locked?'· Exit':''}</span><div><strong>${price}</strong> <b>pts</b></div></div><div class="timer ${view.tick >= 25 ? 'urgent' : ''}"><span>Time left</span><div role="timer">0:${String(30 - view.tick).padStart(2, '0')}</div></div></div><div class="chart" id="plot" data-tick="${view.tick}"></div><div class="seal" role="status">${status(view)}</div><div class="decide">${action}${waitInfo}<p id="notice" role="status"></p></div></section></div>`);
}

function playOf(view, i) {
  if (!view.legs) return view;
  const leg = view.legs[i];
  const me = leg.rows.find(row => row.name === view.name);
  return {...view,...leg,sold:me.t,auto:me.t===30};
}
function exitRows(view) {
  const rows=view.rows.map(row=>`<li class="${row.name===view.name?'me':''}" data-entry="${escape(row.name)}"><span class="place">${view.rows.length===1?'—':row.rank}</span>${avatar(row.seat)}<strong>${view.legs?escape(row.name):named(view,row)}</strong><time datetime="PT${row.t}S">${row.t===30?'Auto · ':''}${row.t}s</time><b>${points(row.q)}</b></li>`).join('');
  return `<div class="columnlabels"><b>${escape(view.pair)}</b><span>Exit</span><span>Points</span></div><ol class="standings" aria-label="Exits, highest first">${rows}</ol>`;
}
function totals(view) {
  const censored=view.series.length===1;
  const rows=view.series.map(row=>`<tr class="${row.name===view.name?'me':''}"><td>${censored?'—':row.rank}</td><th scope="row">${named(view,row)}</th>${row.points.map(n=>`<td>${n}</td>`).join('')}<td>${row.total}</td></tr>`).join('');
  return `<table class="series-board"><caption>Series standings</caption><thead><tr><th scope="col">Pos</th><th scope="col">Player</th><th scope="col">M1</th><th scope="col">M2</th><th scope="col">M3</th><th scope="col">Total</th></tr></thead><tbody>${rows}</tbody></table>
  <p class="series-note">${view.incomplete?`${view.incomplete} didn’t finish. Only finishers score. `:''}M1–M3 are the points for each market.</p>`;
}
function receipt(view){
  const local=view.network==='localnet';
  const sources=(view.legs||[view]).map(leg=>{
    const stamp=new Date(leg.source*1000).toISOString().slice(0,16).replace('T',' ');
    return `<div><a rel="noreferrer" target="_blank" href="https://www.geckoterminal.com/solana/pools/${escape(leg.address)}">${escape(leg.pair)}</a> · ${stamp} UTC</div>`;
  }).join('');
  return `<details id="draw-info"><summary>${view.legs?'How the markets were picked':'How this chart was picked'}</summary><div class="provenance">${sources}GeckoTerminal · One historical minute per second. Each chart starts at 100 points. No trades.</div>
   <p>${local?'Executed locally with MagicBlock VRF bytecode. Not a devnet transaction.':'MagicBlock VRF draw on Solana devnet.'} The draw picks the replay. The game server times each exit.</p>
   <p class="receipt">Commitment <code>${escape(view.commitment)}</code><br>Request <code>${escape(view.proof.request)}</code><br>Callback <code>${escape(view.proof.fulfill)}</code></p>
   <button class="quiet" id="verify">${local?'Verify local receipt':'Verify devnet receipt'}</button><p id="verified" role="status"></p></details>`;
}
const rematchText=v=>v.legs?'Run it back · 3 new charts':'Fresh chart, same group';
function result(view) {
  const tour=!!view.legs;
  const summary=tour?seriesSummary(view):outcome(view);
  const rematch=view.remaining===0?'<p class="local" id="no-fresh">No fresh charts left in this set.</p>':`<button class="primary" id="rematch">${rematchText(view)} ${arrow}</button>`;
  const tabs=tour?`<div class="market-strip" role="group" aria-label="Compare exits by market">${view.legs.map((leg,i)=>`<button type="button" data-market="${i}" aria-pressed="${i===0}">${escape(leg.pair)}</button>`).join('')}</div>`:'';
  display(`<div class="stage done group-done ${tour?'tour':''}">${top(tour?'The Gauntlet':'Group results')}<section class="sheet"><div class="ending">
  <div class="evidence"><div class="rankline">${escape(summary.rank)} · ${tour?`${summary.total} series points`:escape(summary.exit)}</div><h1 tabindex="-1">${escape(summary.heading)}</h1><p class="delta">${escape(summary.caption)}</p>
  ${tabs}<div class="chart" id="plot" data-tick="${view.tick}"></div>${tour?`<div id="leg-results" aria-live="polite">${exitRows(playOf(view,0))}</div>`:''}</div>
  <div class="scoreboard">${tour?totals(view):exitRows(view)}${recognition(view)}${rematch}<button class="primary" id="preview">Preview result card ${arrow}</button>${receipt(view)}${footer}</div>
  </div></section></div>`);
  for(const tab of document.querySelectorAll('[data-market]')) tab.addEventListener('click',()=>{
    for(const item of document.querySelectorAll('[data-market]'))item.setAttribute('aria-pressed',String(item===tab));
    $('#leg-results').innerHTML=exitRows(playOf(view,Number(tab.dataset.market)));
    draw(view);
  });
  draw(view);
  observePlot();
}

function stopClock() {
  if (timer) clearInterval(timer);
  timer = null;
}

// Patch ticks in place so keyboard focus and the Sell button survive every refresh.
function paint(view) {
  const live = $('.group-live');
  if (!live) return false;
  const locked = view.sold !== null;
  const price = points(view.quotes[locked ? view.sold : view.tick]);
  const score = live.querySelector('.score strong');
  if (score) score.textContent = price;
  const timerBox = live.querySelector('.timer');
  if (timerBox) {
    timerBox.classList.toggle('urgent', view.tick >= 25);
    const clock = timerBox.querySelector('div');
    if (clock) clock.textContent = `0:${String(Math.max(0, 30 - view.tick)).padStart(2, '0')}`;
  }
  const seal = live.querySelector('.seal');
  if (seal && !pendingSell) seal.innerHTML = status(view);
  const count = $('#waitingCount');
  if (count) count.textContent = `${view.count}/${view.size}`;
  const plot = $('#plot');
  if (plot) {
    plot.dataset.tick = String(view.tick);
    draw(view);
  }
  return true;
}

function focusSeal() {
  const seal = $('.seal');
  if (!seal) return;
  seal.tabIndex = -1;
  seal.focus({ preventScroll: true });
}

function apply(view, options = {}) {
  const stays = current
    && ['live', 'waiting'].includes(current.state)
    && current.state === view.state
    && current.leg === view.leg
    && current.name === view.name
    && current.sold === view.sold
    && $('.group-live');
  if (stays) {
    soundState(view);
    current = view;
    paint(view);
    if (options.seal) focusSeal();
    return;
  }
  render(view, options);
}

function render(view, options = {}) {
  const scores=view.series||view.rows||[];
  soundState(view,scores.length>1&&scores.find(s=>s.name===view.name)?.rank===1);
  current = view;
  if (['ready', 'invite'].includes(view.state)) { stopClock(); before(view); }
  else if (view.state === 'full') { stopClock(); blocked('Group full.', 'All the spots are taken. Ask for the rematch link.'); }
  else if (view.state === 'incomplete') {stopClock();blocked('Time’s up.', 'You didn’t finish all three markets before the cutoff. No series rank this time.');}
  else if (view.state === 'closed') { stopClock(); blocked('Time’s up.', 'This invite has closed. Results are only for the people who played.'); }
  else if (view.state === 'result') { stopClock(); result(view); }
  else {
    active(view);
    draw(view);
    observePlot();
    if (options.seal) focusSeal();
    if (!timer) timer = setInterval(refresh, 500);
  }
}

function setNotice(message) {
  const n = $('#notice');
  if (n && !n.querySelector('#fresh')) n.textContent = message || '';
}

function addRetry() {
  if ($('#retry')) return;
  const n = $('#notice');
  if (!n || !n.parentNode) return;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.id = 'retry';
  retry.className = 'quiet';
  retry.dataset.offline = '1';
  retry.textContent = 'Check again';
  n.insertAdjacentElement('afterend', retry);
}

function removeOfflineRetry() {
  const retry = document.querySelector('#retry[data-offline]');
  if (retry) retry.remove();
}

function showOffline(message) {
  offline = true;
  setNotice(message);
  addRetry();
}

function clearOffline() {
  removeOfflineRetry();
  if (!offline) return;
  offline = false;
  setNotice('');
}

function restoreSell() {
  const sell = $('#sell');
  if (!sell) return;
  sell.disabled = false;
  sell.innerHTML = `I’D SELL HERE ${arrow}`;
  if (document.activeElement === document.body) sell.focus({ preventScroll: true });
}

const landed = (view) => view.sold != null || ['waiting', 'result', 'closed', 'full'].includes(view.state);

// Keep a newer server-released chart when a same-leg snapshot was timed earlier.
function latestChart(view) {
  return current?.state === 'live' && view.state === 'live' && current.sold == null
    && current.name === view.name && current.leg === view.leg
    && current.tick > view.tick
    ? {...current, sold: view.sold, auto: view.auto}
    : view;
}

function confirmSale(view) {
  mutations++; // Discard older reads and the other half of the POST/poll race.
  saleInFlight = pendingSell = false;
  clearOffline();
  apply(latestChart(view), { seal: true });
}

async function refresh(force = false) {
  if (!id || (busy && !force)) return;
  if (!force && refreshing) return;
  const token = mutations;
  if (!force) refreshing = true;
  try {
    const view = await api();
    if (token !== mutations) return;
    if (saleInFlight) {
      if (view.name !== current.name || view.leg !== current.leg) return;
      // A saved manual exit is definitive. An automatic close can race a pending write.
      if (view.sold != null && view.sold < 30) return confirmSale(view);
      if (view.state === 'live' && view.sold == null && view.tick >= current.tick) apply(view);
      return;
    }
    if (pendingSell) {
      if (landed(view)) return confirmSale(view);
      pendingSell = false;
      clearOffline();
      apply(latestChart(view));
      restoreSell();
      setNotice('Your exit wasn’t saved. Tap Sell to try again.');
      return;
    }
    // A delayed read must not undo an exit, but a confirmed new leg starts unsold.
    if (current?.leg && view.leg && view.leg < current.leg) return;
    if (current?.leg === view.leg && current?.sold != null && view.sold == null && ['live', 'waiting'].includes(view.state)) return;
    clearOffline();
    // A break has no advancing price. Keep the user's keyboard target and sound menu mounted.
    if (current?.state === 'break' && view.state === 'break' && current.leg === view.leg) return;
    if(current?.state===view.state&&['ready','invite','result','closed','full','incomplete'].includes(view.state))return;
    apply(view);
  } catch (error) {
    if(token!==mutations||saleInFlight)return;
    if (error.status === 404) {
      stopClock();
      pendingSell = false;
      removeOfflineRetry();
      blocked('Wrong link.', 'Ask for the full invite link.');
    } else if (!current) {
      stopClock();
      if (error.status === 503) blocked('Chart not ready.', error.message || 'The draw is not confirmed. No clock has started.');
      else blocked('Connection interrupted.', 'Check your connection and try again.', true);
    } else showOffline(error.status ? error.message : pendingSell ? 'Offline. Checking your exit…' : 'You’re offline. Checking the server again.');
  } finally { if (!force) refreshing = false; }
}

function checkAgain() {
  if (!id || saleInFlight) return;
  mutations++;
  return refresh(true);
}

async function copy() {
  try {
    await navigator.clipboard.writeText(invite());
    $('#copied').textContent = 'Link copied.';
  } catch {
    const input = $('#manual');
    input.hidden = false;
    input.value = invite();
    input.select();
    $('#copied').textContent = 'Select and copy the link above.';
  }
}

document.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  const form = event.target;
  const making = form.id === 'setup';
  const data = new FormData(form);
  const control = form.querySelector('button');
  const original = control.innerHTML;
  control.disabled = true;
  control.textContent = making ? 'Drawing your chart…' : 'Opening your round…';
  const notice = $('#notice');
  if (notice) notice.textContent = making ? 'Checking the draw. Your clock is off.' : '';
  try {
    if (making) {
      const view = await api('', { name: data.get('name'), size: Number(data.get('size')), mode:data.get('mode'), nonce });
      history.pushState({}, '', `/play/${view.id}`);
      location.reload();
      return;
    }
    const view = await api('start', data.has('name') ? { name: data.get('name') } : {});
    mutations++;
    offline = false;
    apply(view);
  } catch (error) {
    const message = error.status ? error.message : 'Connection interrupted. Check the link and try again.';
    if (making && error.status === 503) {
      const n = $('#notice');
      if (n) {
        n.textContent = `${message} `;
        const link = document.createElement('a');
        link.href = '/new';
        link.id = 'fresh';
        link.textContent = 'Start a fresh invite';
        n.append(link);
      }
    } else { const n = $('#notice'); if (n) n.textContent = message; }
    if (control.isConnected) { control.innerHTML = original; control.disabled = false; }
    if (!making && (!error.status || error.status >= 500)) { mutations++; await refresh(true); }
  } finally { busy = false; }
});

document.addEventListener('click', async (event) => {
  const control = event.target.closest('button');
  if (!control || control.disabled) return;
  if(control.id==='next'&&!busy&&current?.state==='break'){
    busy=true;control.disabled=true;mutations++;
    try{const v=await api('next',{leg:current.leg});mutations++;apply(v)}
    catch{mutations++;await refresh(true);if(current?.state==='break')setNotice('Check your connection. The next turn has not been confirmed.');}
    finally{busy=false;control.disabled=false}return;
  }
  if (control.id === 'copy') return copy();
  if (control.id === 'retry') return checkAgain();
  if (control.id === 'preview' && current) return groupPostcard(current);
  // The browser submits a form after click dispatch. Only the submit handler may lock its button.
  if (!['sell', 'verify', 'rematch'].includes(control.id) || busy) return;
  if (control.id === 'sell') {
    if (pendingSell) return;
    const token = ++mutations;
    pendingSell = true;
    saleInFlight = true;
    clearOffline();
    setNotice('');
    control.disabled = true;
    control.textContent = 'Selling…';
    $('.seal').textContent = 'Waiting for confirmation.';
    let view;
    try {
      view = await api('sell', {leg:current.leg});
    } catch {
      if (token !== mutations) return;
      saleInFlight = false;
      mutations++;
      return refresh(true);
    }
    if (token === mutations) confirmSale(view);
    return;
  }
  busy = true;
  control.disabled = true;
  try {
    if (control.id === 'verify') {
      const answer = await api('check', {});
      $('#verified').textContent = answer.verified ? (current.network==='localnet'?'Verified locally. The draw matches the replay.':'Verified on Solana devnet.') : 'Verification failed.';
    } else if (control.id === 'rematch') {
      control.textContent = 'Drawing a fresh chart…';
      const view = await api('rematch', { nonce: fresh() });
      location.assign(`/play/${view.id}`);
      return;
    }
  } catch (error) {
    const message = error.status ? error.message : 'Connection interrupted. Try again.';
    if (control.id === 'verify') { const verified = $('#verified'); if (verified) verified.textContent = message; }
    else {
      const n = $('#notice');
      if (n) n.textContent = message;
      if (control.id === 'rematch') control.innerHTML = `${rematchText(current)} ${arrow}`;
    }
    if (control.isConnected) control.disabled = false;
  } finally { busy = false; }
});

window.addEventListener('resize', () => draw(current));
window.addEventListener('online', () => { if (!saleInFlight) { mutations++; refresh(true); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !saleInFlight) { mutations++; refresh(true); } });

if (route === '/new') compose();
else if (!id) blocked('Wrong link.', 'Ask for the full invite link.');
else {
  display(slip('<h1 tabindex="-1">One sec.</h1><p role="status">Finding the challenge…</p>'));
  refresh();
}