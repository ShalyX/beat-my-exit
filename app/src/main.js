import {soundState} from './sound.js';
import {grade} from './round.js';
import { postcard } from './card.js';
import { story, earlier, dare } from './story.js';
import { display, openDialog } from './ui.js';
import { live, finished, timeLabel, statusText, decision } from './board.js';
import { start, sell, advance, points } from './round.js';
import { chart } from './chart.js';

const quotes = __STORY_POINTS__;
const $ = (s) => document.querySelector(s);
let timer,
  round,
  practising = false;

function enter() {
  if (round) return;
  try {
    round = start(quotes, performance.now());
  } catch {
    openDialog(
      '<h2>Chart unavailable</h2><p class="sub">The clock hasn’t started. Reopen the game to try again.</p><button id="close" class="primary">Back to the dare</button>',
    );
    return;
  }
  display(live(round));
  refresh();
}
function draw() {
  const plot = $('#plot');
  if (plot && round) plot.innerHTML = chart(round, plot.clientWidth, plot.clientHeight);
}
function refresh(action) {
  if (!round || round.closed) return;
  clearTimeout(timer);
  const now = performance.now();
  const locked = action === 'sell' && sell(round, now);
  advance(round, now, action === 'skip');
  soundState({state:round.closed?'result':'live',tick:round.tick,sold:round.sold},round.closed&&grade(round).rank===1);
  if (round.closed) {
    practising = true;
    display(finished(round));
    draw();
    return;
  }
  const { quotes, tick, startAt } = round;
  $('#points').textContent = points(quotes[tick]);
  $('#clock').textContent = timeLabel(tick);
  $('.timer').classList.toggle('urgent', tick >= 25);
  if (locked) {
    const seal = $('.seal'),
      plot = $('#plot');
    seal.innerHTML = statusText(round);
    $('.decide').innerHTML = decision(round);
    plot.classList.add('just');
    setTimeout(() => plot.classList.remove('just'), 420);
    seal.tabIndex = -1;
    seal.focus({ preventScroll: true });
  } else if (tick && tick % 5 === 0) {
    $('#update').textContent = `${30 - tick} seconds left. ${points(quotes[tick])} points.`;
  }
  draw();
  timer = setTimeout(refresh, Math.max(5, startAt + 1000 * (tick + 1) - performance.now() + 1));
}

// No reset during a running challenge. Once the tape is known, call subsequent rounds practice.
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const action = button.id;
  if (event.detail > 1 && ['sell', 'skip', 'enter'].includes(action)) return;
  if (round && !round.closed) {
    if (action === 'sell' || action === 'skip') refresh(action);
    return;
  }
  switch (action) {
    case 'home':
      soundState(null);
      round = null;
      display(story(), '#laugh');
      break;
    case 'before':
      earlier();
      break;
    case 'laugh':
      display(dare(practising));
      break;
    case 'enter':
      enter();
      break;
    case 'preview':
      if (round?.closed) postcard(round);
      break;
    case 'again':
      soundState(null);
      round = null;
      display(dare(true));
      break;
  }
});
window.addEventListener('resize', draw);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});
display(story(), null);