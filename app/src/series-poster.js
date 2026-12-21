import { titleFor, resultName } from './titles.js';
import { points } from './round.js';

const PAPER = '#fffaf0';
const INK = '#191621';
const YELLOW = '#ffcf37';
const BLUE = '#2345b8';
const RED = '#dc2c22';
const DIM = '#615c55';
const CARD = '#fffdf6';

const ordinal = (place) => {
  const tens = place % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[place % 10] ?? 'th');
  return `${place}${suffix}`;
};

export const pairLabel = (pair) => {
  const value = typeof pair === 'string' ? pair.trim() : '';
  return value || 'Pair not recorded';
};

export const networkShort = (network) =>
  network === 'localnet' ? 'Localnet' : network === 'devnet' ? 'Devnet' : 'Network not recorded';

export const networkLabel = (network) =>
  network === 'localnet'
    ? 'Localnet, local MagicBlock VRF bytecode'
    : network === 'devnet'
      ? 'Devnet, MagicBlock VRF draw'
      : 'Network not recorded';

const number = (value) => {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const viewerRow = (view, leg) => {
  const rows = Array.isArray(leg?.rows) ? leg.rows : [];
  return rows.find((row) => row.name === view.name) ?? null;
};

const exitText = (name, row) => {
  if (!row) return `${name} had no recorded exit`;
  const time = number(row.t);
  const score = number(row.q);
  if (time === null || score === null) return `${name} had no recorded exit`;
  return time === 30
    ? `${name} auto-closed at 30s for ${points(score)} points`
    : `${name} sold at ${time}s for ${points(score)} points`;
};

// Pure, view-only summary. A one-entrant series has no place and no victory.
export function seriesSummary(view) {
  const series = view?.series;
  if (!Array.isArray(series) || series.length === 0)
    throw new Error('A series result needs at least one entrant.');
  const mine = series.find((row) => row.name === view.name);
  if (!mine) throw new Error('The series result does not include this player.');
  const total = number(mine.total);
  if (total === null) throw new Error('The series result needs a total.');
  if (series.some((row) => number(row.total) === null))
    throw new Error('Every entrant needs a series total.');

  if (series.length === 1) {
    return {
      heading: 'ONE ENTRANT. NO RANK.',
      rank: 'No rank',
      caption: 'Nobody else played this series.',
      kind: 'solo',
      place: null,
      tied: false,
      total,
      mine,
    };
  }

  const place = 1 + series.filter((row) => number(row.total) > total).length;
  const tied = series.filter((row) => number(row.total) === total).length > 1;
  const rank = tied ? `Tied for ${ordinal(place)}` : ordinal(place);
  const leader = Math.max(...series.map((row) => number(row.total)));
  const leaders = series.filter((row) => number(row.total) === leader);
  const winner = leaders.length === 1 ? leaders[0] : null;
  const winnerHeading = winner ? `${winner.name} took the Gauntlet.` : null;
  const gap = leader - total;

  if (place === 1) {
    if (tied) {
      const others = series
        .filter((row) => row.name !== view.name && number(row.total) === total)
        .map((row) => row.name)
        .join(', ');
      return {
        heading: 'TIED AT THE TOP.',
        rank,
        caption: `Level on ${total} points with ${others}.`,
        kind: 'tie',
        place,
        tied,
        total,
        mine,
      };
    }
    const second = Math.max(
      ...series.filter((row) => row.name !== view.name).map((row) => number(row.total)),
    );
    const lead = total - second;
    return {
      heading: winnerHeading,
      rank,
      caption: `${lead} point${lead === 1 ? '' : 's'} clear of second.`,
      kind: 'win',
      place,
      tied,
      total,
      mine,
    };
  }

  return {
    heading: winnerHeading ?? (tied ? `TIED FOR ${ordinal(place).toUpperCase()}.` : 'TIED AT THE TOP.'),
    rank,
    caption: `${gap} point${gap === 1 ? '' : 's'} behind the leader.`,
    kind: tied ? 'tie' : 'loss',
    place,
    tied,
    total,
    mine,
  };
}

function seriesAlt(view, summary) {
  const legs = view.legs
    .map(
      (leg, index) =>
        `Market ${index + 1}, ${pairLabel(leg.pair)}: ${exitText(view.name, viewerRow(view, leg))}`,
    )
    .join('. ');
  const standings = view.series
    .map((row) => `${resultName(view,row)}, ${number(row.total) ?? 0} series points`)
    .join('; ');
  return `Gauntlet result card. ${summary.heading} ${summary.rank}. ${summary.caption} ${view.name}: ${summary.total} series points. Standings: ${standings}. ${legs}. ${networkLabel(view.network)}.`;
}

export async function seriesPoster(view) {
  const summary = seriesSummary(view);
  const legs = view?.legs;
  if (!Array.isArray(legs) || legs.length !== 3)
    throw new Error('A gauntlet result needs three markets.');
  const quotesByLeg = legs.map((leg) => {
    const quotes = Array.isArray(leg?.quotes) ? leg.quotes.map(number) : [];
    if (quotes.length !== 31 || quotes.some((quote) => quote === null))
      throw new Error('A gauntlet market needs 31 quotes.');
    return quotes;
  });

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
  const rect = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const text = (value, x, y, font, color = INK, align = 'left', max = 490) => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(String(value), x, y, max);
  };
  const line = (x1, y1, x2, y2, color, width = 1) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  };

  rect(0, 0, 540, 675, PAPER);
  rect(0, 0, 540, 87, YELLOW);
  text('BEAT MY EXIT', 25, 59, '400 43px Anton');
  const exitWidth = g.measureText('BEAT MY ').width;
  g.strokeStyle = RED;
  g.lineWidth = 3.5;
  g.beginPath();
  g.ellipse(25 + exitWidth + 45, 43, 55, 23, -0.12, 0, Math.PI * 2);
  g.stroke();
  text('GAUNTLET', 515, 48, '400 26px Anton', INK, 'right');
  text('3 × 30s', 515, 70, '700 11px DM', INK, 'right');
  rect(0, 85, 540, 3, INK);

  const title = summary.heading.toUpperCase();
  const titleSize = title.length > 24 ? 38 : title.length > 18 ? 43 : 50;
  text(title, 25, 148, `400 ${titleSize}px Anton`, INK, 'left', 490);
  text(
    `${summary.rank}  ·  ${summary.total} series points  ·  ${legs.length} markets`,
    26,
    174,
    '700 15px DM',
    DIM,
    'left',
    490,
  );
  text(summary.caption, 26, 196, '500 13px DM', summary.kind === 'win' ? INK : DIM, 'left', 490);

  const hatchCanvas = document.createElement('canvas');
  hatchCanvas.width = 7;
  hatchCanvas.height = 7;
  const hatchContext = hatchCanvas.getContext('2d');
  hatchContext.strokeStyle = BLUE;
  hatchContext.lineWidth = 1;
  hatchContext.globalAlpha = 0.28;
  hatchContext.beginPath();
  hatchContext.moveTo(0, 7);
  hatchContext.lineTo(7, 0);
  hatchContext.stroke();
  const hatch = g.createPattern(hatchCanvas, 'repeat');

  const blockTop = 210;
  const count = view.series.length;
  // Give empty standings rows back to the three plots on smaller teams.
  const extra = (5 - count) * 9;
  const blockHeight = 68 + extra;
  const blockGap = 4;
  legs.forEach((leg, index) => {
    const top = blockTop + index * (blockHeight + blockGap);
    const quotes = quotesByLeg[index];
    const row = viewerRow(view, leg);
    const time = row ? number(row.t) : null;
    const score = row ? number(row.q) : null;
    rect(20, top, 500, blockHeight, CARD);
    g.strokeStyle = INK;
    g.lineWidth = 1.2;
    g.strokeRect(20, top, 500, blockHeight);
    text(String(index + 1), 31, top + 15, '700 12px DM', DIM, 'center');
    text(pairLabel(leg.pair), 44, top + 15, '700 13px DM', INK, 'left', 200);
    const status =
      time === null || score === null
        ? `${view.name} · NO EXIT`
        : time === 30
          ? `${view.name} · AUTO 30s · ${points(score)}`
          : `${view.name} · ${time}s · ${points(score)}`;
    text(status, 512, top + 15, '700 12px DM', time === null || score === null ? DIM : RED, 'right', 230);

    const left = 74;
    const right = 504;
    const plotTop = top + 28;
    const plotBottom = top + blockHeight - 13;
    const min = Math.min(...quotes);
    const max = Math.max(...quotes);
    const flat = max === min;
    const x = (tick) => left + ((right - left) * tick) / 30;
    const y = (value) =>
      flat
        ? (plotTop + plotBottom) / 2
        : plotBottom - ((plotBottom - plotTop) * (value - min)) / (max - min);
    text(points(max), left - 6, plotTop + 4, '500 8px DM', DIM, 'right');
    if (!flat) text(points(min), left - 6, plotBottom, '500 8px DM', DIM, 'right');
    for (let grid = 0; grid <= 2; grid++) {
      const gy = plotTop + ((plotBottom - plotTop) * grid) / 2;
      line(left, gy, right, gy, grid === 1 ? '#19162124' : '#19162112');
    }
    g.beginPath();
    quotes.forEach((value, tick) => (tick ? g.lineTo(x(tick), y(value)) : g.moveTo(x(tick), y(value))));
    g.lineTo(right, plotBottom);
    g.lineTo(left, plotBottom);
    g.closePath();
    g.fillStyle = hatch || '#2345b818';
    g.fill();
    g.beginPath();
    quotes.forEach((value, tick) => (tick ? g.lineTo(x(tick), y(value)) : g.moveTo(x(tick), y(value))));
    g.strokeStyle = BLUE;
    g.lineWidth = 2.4;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.stroke();

    if (row && time !== null && score !== null) {
      const tick = Math.max(0, Math.min(30, time));
      const px = x(tick);
      const py = y(score);
      g.beginPath();
      g.arc(px, py, 6, 0, Math.PI * 2);
      g.fillStyle = CARD;
      g.fill();
      g.beginPath();
      g.arc(px, py, 4.2, 0, Math.PI * 2);
      g.fillStyle = RED;
      g.fill();
      g.strokeStyle = RED;
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(px, py, 11, 8.5, -0.18, 0, Math.PI * 2);
      g.stroke();
    }
  });

  const tableTop = 432 + extra * 3;
  const rowHeight = Math.max(15, Math.min(30, Math.floor(160 / count)));
  const tableHeight = 42 + rowHeight * count + 8;
  rect(20, tableTop, 500, tableHeight, CARD);
  g.strokeStyle = INK;
  g.lineWidth = 1.2;
  g.strokeRect(20, tableTop, 500, tableHeight);
  text('SERIES STANDINGS', 30, tableTop + 18, '700 12px DM', INK);

  const ranks = view.series.map((row) => {
    const raw = number(row.rank);
    if (raw !== null && Number.isInteger(raw) && raw > 0) return raw;
    return (
      1 +
      view.series.filter(
        (other) => (number(other.total) ?? -Infinity) > (number(row.total) ?? -Infinity),
      ).length
    );
  });
  const rankCounts = new Map();
  ranks.forEach((rank) => rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1));
  if ([...rankCounts.values()].some((value) => value > 1))
    text('T = TIED', 510, tableTop + 18, '500 9px DM', DIM, 'right');

  const columns = [300, 352, 404];
  text('PLACE', 38, tableTop + 36, '700 9px DM', DIM, 'center');
  text('PLAYER', 60, tableTop + 36, '700 9px DM', DIM, 'left');
  columns.forEach((x, index) =>
    text(`LEG ${index + 1}`, x, tableTop + 36, '700 9px DM', DIM, 'center'),
  );
  text('TOTAL', 510, tableTop + 36, '700 9px DM', DIM, 'right');

  const firstRow = tableTop + 44;
  view.series.forEach((row, index) => {
    const center = firstRow + rowHeight * index + rowHeight / 2;
    const mine = row.name === view.name;
    if (mine) rect(24, firstRow + rowHeight * index + 1, 492, rowHeight - 2, YELLOW);
    const rank =
      summary.kind === 'solo'
        ? '—'
        : rankCounts.get(ranks[index]) > 1
          ? `T${ranks[index]}`
          : String(ranks[index]);
    text(rank, 38, center + 5, '700 13px DM', mine ? INK : DIM, 'center');
    const label = titleFor(view,row);
    if (label) {
      text(row.name, 60, center - 1, '700 13px DM', INK, 'left', 220);
      text(label, 60, center + 11, '700 10px DM', INK, 'left', 220);
    } else text(row.name, 60, center + 5, `${mine ? 700 : 500} 15px DM`, INK, 'left', 220);
    for (let legIndex = 0; legIndex < 3; legIndex++) {
      const value = Array.isArray(row.points) ? row.points[legIndex] : null;
      text(value ?? '–', columns[legIndex], center + 5, `${mine ? 700 : 500} 14px DM`, INK, 'center');
    }
    text(number(row.total) ?? '–', 510, center + 5, '700 16px DM', INK, 'right');
  });

  text(
    `${legs.length} REAL MARKETS  /  30S EACH  /  POINTS, NOT TRADES`,
    270,
    646,
    '700 11px DM',
    INK,
    'center',
    500,
  );
  text(
    `${networkShort(view.network)}  ·  GeckoTerminal  ·  Historical minute closes`,
    270,
    663,
    '500 10px DM',
    DIM,
    'center',
    510,
  );

  return {
    url: canvas.toDataURL('image/png'),
    alt: seriesAlt(view, summary),
    filename: 'Beat-My-Exit-Gauntlet.png',
  };
}