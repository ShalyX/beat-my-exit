import { titleFor, resultName } from './titles.js';
import { openDialog } from './ui.js';
import { points } from './round.js';
import { outcome } from './group-outcome.js';
import { networkLabel, networkShort, pairLabel, seriesPoster } from './series-poster.js';

const exitLine = (name, row) =>
  Number(row.t) === 30
    ? `${name} auto-closed at 30s for ${points(row.q)} points`
    : `${name} sold at ${row.t}s for ${points(row.q)} points`;

function soloAlt(view, summary) {
  return `Result card. ${pairLabel(view.pair)}. ${networkLabel(view.network)}. ${summary.rank}. ${view.rows.map((row) => exitLine(resultName(view,row), row)).join('; ')}.`;
}

// Result-only artifact. No private conversation, future server state or invite credential.
async function soloPoster(view) {
  await Promise.all([
    document.fonts.load('400 52px Anton'),
    document.fonts.load('700 18px DM'),
    document.fonts.load('500 16px DM'),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  const ink = '#191621',
    paper = '#fffaf0',
    yellow = '#ffcf37',
    blue = '#2345b8',
    red = '#dc2c22';
  const rect = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const text = (value, x, y, font, color = ink, align = 'left', max = 490) => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(String(value), x, y, max);
  };
  const summary = outcome(view);
  const heading = summary.cardTitle;
  rect(0, 0, 540, 675, paper);
  rect(0, 0, 540, 87, yellow);
  text('BEAT MY EXIT', 25, 59, '400 43px Anton');
  const width = g.measureText('BEAT MY ').width;
  g.strokeStyle = red;
  g.lineWidth = 3.5;
  g.beginPath();
  g.ellipse(25 + width + 45, 43, 55, 23, -0.12, 0, Math.PI * 2);
  g.stroke();
  rect(0, 85, 540, 3, ink);
  text(heading, 25, 150, `400 ${heading.length > 22 ? 42 : 51}px Anton`, ink, 'left', 490);
  text(summary.exit.toUpperCase(), 26, 181, '700 17px DM', '#615c55', 'left', 490);

  const left = 31,
    right = 509,
    top = 222,
    bottom = 406;
  const x = (tick) => left + ((right - left) * tick) / 30;
  const y = (score) => top + ((bottom - top) * (13000 - score)) / 5000;
  rect(22, 202, 496, 225, '#fffdf6');
  g.strokeStyle = ink;
  g.lineWidth = 1.5;
  g.strokeRect(22, 202, 496, 225);
  g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const yy = top + ((bottom - top) * i) / 4;
    g.strokeStyle = '#1a172128';
    g.beginPath();
    g.moveTo(left, yy);
    g.lineTo(right, yy);
    g.stroke();
  }
  g.strokeStyle = blue;
  g.lineWidth = 3;
  g.lineJoin = 'round';
  g.beginPath();
  view.quotes.forEach((score, tick) =>
    tick ? g.lineTo(x(tick), y(score)) : g.moveTo(x(tick), y(score)),
  );
  g.stroke();
  for (const row of view.rows) {
    g.fillStyle = row.name === view.name ? red : ink;
    g.beginPath();
    g.arc(x(row.t), y(row.q), row.name === view.name ? 5 : 3.5, 0, Math.PI * 2);
    g.fill();
    if (row.name === view.name) {
      g.strokeStyle = red;
      g.lineWidth = 2.5;
      g.beginPath();
      g.ellipse(x(row.t), y(row.q), 15, 11, -0.18, 0, Math.PI * 2);
      g.stroke();
    }
  }
  text('YOUR EXIT IS RINGED IN RED', 270, 449, '700 13px DM', red, 'center');
  const rowHeight = Math.min(35, 150 / view.rows.length);
  view.rows.forEach((row, index) => {
    const yy = 481 + index * rowHeight;
    if (row.name === view.name) rect(24, yy - 23, 492, rowHeight - 2, yellow);
    if (view.rows.length > 1) text(row.rank, 39, yy, '700 15px DM', '#615c55', 'center');
    const label = titleFor(view,row);
    if (label) {
      text(row.name, 70, yy - 10, '700 13px DM', ink, 'left', 215);
      text(label, 70, yy + 2, '700 10px DM', ink, 'left', 215);
    } else text(row.name, 70, yy, '700 18px DM', ink, 'left', 215);
    text(Number(row.t) === 30 ? '30s auto' : `${row.t}s`, 375, yy, '500 16px DM', '#615c55', 'right');
    text(points(row.q), 496, yy, '700 18px DM', ink, 'right');
  });
  text('REAL GROUP  /  SIMULATED HISTORICAL EXITS', 270, 645, '700 13px DM', ink, 'center');
  text(
    `${pairLabel(view.pair)} · GeckoTerminal · ${networkShort(view.network)}`,
    270,
    663,
    '500 11px DM',
    '#615c55',
    'center',
    510,
  );
  return {
    url: canvas.toDataURL('image/png'),
    alt: soloAlt(view, summary),
    filename: 'Beat-My-Exit-Group.png',
  };
}

export async function groupPostcard(view) {
  openDialog(
    '<div class="share"><h2>Share preview</h2><p class="sub">Only the result. Nothing posts automatically.</p><div id="snapshot" role="status">Preparing your image…</div><div id="shareActions"><button class="quiet" id="close">Back to results</button></div></div>',
  );
  const target = document.querySelector('#snapshot');
  try {
    const artifact = view?.mode === 'gauntlet' ? await seriesPoster(view) : await soloPoster(view);
    if (!target.isConnected || !target.closest('dialog[open]')) return;
    const image = new Image();
    image.src = artifact.url;
    await image.decode();
    image.alt = artifact.alt;
    target.replaceChildren(image);
    const save = document.createElement('a');
    save.download = artifact.filename;
    save.href = artifact.url;
    save.className = 'primary';
    save.textContent = 'Save result image';
    document.querySelector('#shareActions').prepend(save);
  } catch {
    if (target.isConnected) target.textContent = 'The image couldn’t be prepared. Go back and try again.';
  }
}