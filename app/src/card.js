import { use, heads, shades } from './art.js';
import { openDialog } from './ui.js';
import { grade, points, rankLabel } from './round.js';
import { chart } from './chart.js';

// Compose the image from round data and cast artwork only. Never screenshot the thread or the reply.
function picture(src) {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = src;
  });
}
async function makePoster(round) {
  const { auto, sold, quotes } = round;
  const fmt = (t) => points(quotes[t]);
  const paper = '#fffaf0',
    ink = '#191621',
    dim = '#5a514c',
    markColor = '#ffcf37',
    bg = '#fffdf6';
  const display = 'Anton',
    sans = 'DM',
    black = '#171422';
  const { rank, unique, all, margin } = grade(round),
    title = margin === 0 ? 'I tied Timi.' : margin > 0 ? 'I beat Timi.' : 'Timi beat me.';
  const graph = chart(round, 486, 222);
  const d = document.querySelector('body>svg defs').outerHTML;
  const scene = (w, h, data) =>
    picture(
      'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}" font-family="Arial">${d}${data}</svg>`,
        ),
    );
  const getArt = async () => {
    let items = `<g transform="translate(25 196)">${graph.replace('<svg ', '<svg width="486" height="222" ').replaceAll('>You<', '>Me<')}</g>`;
    items += `<g transform="translate(319 7) rotate(-7 44 50) scale(.46)">${use('tim')}</g><g transform="translate(421 4) rotate(9 40 60) scale(.47)">${use('dam')}</g>`;
    for (const [idx, obj] of all.entries())
      items += `<g transform="translate(71 ${452 + idx * 37}) scale(.108)"><defs><clipPath id="port${idx}"><circle r="118"/></clipPath></defs><circle r="127" fill="${ink}"/><circle r="118" fill="${shades[obj.name]}"/><g clip-path="url(#port${idx})">${use(heads[obj.name], 'translate(-120 -120)')}</g></g>`;
    return scene(540, 675, items);
  };
  const [art] = await Promise.all([
    getArt(),
    document.fonts.load(`400 38px ${display}`),
    document.fonts.load(`700 16px ${sans}`),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  const rect = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const type = (s, x, y, font, color = ink, align = 'left', max = 490) => {
    g.font = font;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(s, x, y, max);
  };
  rect(0, 0, 540, 675, paper);
  rect(0, 0, 540, 86, markColor);
  g.save();
  g.translate(25, 59);
  g.rotate(-0.053);
  g.font = `400 ${41}px ${display}`;
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.fillStyle = black;
  g.fillText('BEAT MY EXIT', 0, 0);
  let p = g.measureText('BEAT MY ').width,
    l = g.measureText('EXIT').width;
  g.strokeStyle = '#ea3224';
  g.lineWidth = 4;
  g.beginPath();
  g.ellipse(p + l / 2, -14, l * 0.68, 22, -0.15, 0.15, 6.65);
  g.stroke();
  g.restore();
  rect(23, 194, 490, 226, black);
  rect(25, 196, 486, 222, bg);
  for (let i = 0; i < 5; i++) rect(23, 435 + 37 * i, 490, 35, all[i].name === 'You' ? markColor : paper);
  g.save();
  g.beginPath();
  g.rect(0, 0, 540, 88);
  g.rect(0, 194, 540, 481);
  g.clip();
  g.drawImage(art, 0, 0, 540, 675);
  g.restore();
  rect(0, 87, 540, 3, black);
  type(title.toUpperCase(), 23, 149, `400 ${56}px ${display}`);
  type(
    `${rankLabel(rank, unique)}   /   ${fmt(sold)} points   /   ${sold}s${auto ? ' (auto)' : ''}`,
    25,
    179,
    `700 18px ${sans}`,
    dim,
  );
  for (const [i, a] of all.entries()) {
    const y = 458 + 37 * i,
      isMe = a.name === 'You',
      c = isMe ? black : ink;
    type(String(all.findIndex((item) => a.q === item.q) + 1), 39, y, `700 15px ${sans}`, c, 'center');
    type(isMe ? 'Me' : a.name, 97, y, `700 18px ${sans}`, c);
    type(a.t + 's', 370, y, `500 16px ${sans}`, isMe ? black : dim, 'right');
    type(fmt(a.t), 493, y, `700 18px ${sans}`, c, 'right');
  }
  type('Financial Freedom By Friday  /  Story opponents', 270, 642, `700 15px ${sans}`, ink, 'center');
  type(
    'NOAH/SOL  ·  GeckoTerminal  ·  17 Dec 2026  ·  Simulated exits',
    270,
    662,
    `500 13px ${sans}`,
    dim,
    'center',
  );
  return canvas.toDataURL('image/png');
}
export async function postcard(round) {
  const $ = (s) => document.querySelector(s);
  const fmt = (t) => points(round.quotes[t]);
  const g = grade(round);
  openDialog(
    `<div class="share"><h2>Share preview</h2><p class="sub">Only the result. Nothing posts automatically.</p><div id="snapshot" role="status">Preparing your image…</div><div id="shareActions"><button class="quiet" id="close">Back to results</button></div></div>`,
  );
  const target = $('#snapshot');
  try {
    const url = await makePoster(round);
    if (!target.isConnected || !target.closest('dialog[open]')) return;
    const img = await picture(url);
    if (!target.isConnected || !target.closest('dialog[open]')) return;
    img.alt = `${g.pair} ${rankLabel(g.rank, g.unique)}. ${g.all.map((x) => `${x.name}: ${fmt(x.t)} at ${x.t} seconds`).join('; ')}. Fictional story opponents.`;
    target.replaceChildren(img);
    const save = document.createElement('a');
    save.download = 'Beat-My-Exit.png';
    save.href = url;
    save.className = 'primary';
    save.textContent = 'Save result image';
    $('#shareActions').prepend(save);
  } catch {
    target.textContent =
      'The image couldn’t be prepared. Your result is still here. Go back and try again.';
  }
}
