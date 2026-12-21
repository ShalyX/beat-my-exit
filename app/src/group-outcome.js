import { points } from './round.js';

const ordinal = (place) => {
  const tens = place % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[place % 10] ?? 'th');
  return `${place}${suffix}`;
};

const placeLabel = (place, tied) => (tied ? `Tied for ${ordinal(place)}` : ordinal(place));

// Pure, view-only summary shared by the group board and the PNG card.
// Ranks are recomputed from scores so every shared score keeps the same competition ordinal.
export function outcome(view) {
  const rows = view?.rows;
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('A group result needs at least one player.');
  const mineIndex = rows.findIndex((row) => row.name === view.name);
  if (mineIndex === -1) throw new Error('The group result does not include this player.');
  const mine = rows[mineIndex];

  // Selling at tick 30 is impossible; reaching 30s is always the deadline auto close.
  const auto = view.auto === true || mine.t === 30;
  const exit = auto
    ? `Auto-closed at 30s for ${points(mine.q)} points.`
    : `Sold at ${mine.t}s for ${points(mine.q)} points.`;

  // A group round can close with one starter. With nobody to compare against there is no win or place.
  if (rows.length === 1) {
    return {
      heading: 'No rival this round.',
      rank: 'No rank',
      caption: 'Nobody else played before the invite closed.',
      exit,
      cardTitle: 'NO RIVAL THIS ROUND.',
    };
  }

  const rivals = rows.filter((_, index) => index !== mineIndex);
  const place = 1 + rows.filter((row) => row.q > mine.q).length;
  const tied = rows.filter((row) => row.q === mine.q).length > 1;
  const rank = placeLabel(place, tied);

  if (place === 1) {
    const second = Math.max(...rivals.map((row) => row.q));
    const lead = mine.q - second;
    if (tied) {
      return {
        heading: 'You tied at the top.',
        rank,
        caption: `Same score. ${points(lead)} points between you.`,
        exit,
        cardTitle: 'WE TIED AT THE TOP.',
      };
    }
    return {
      heading: 'You beat the group.',
      rank,
      caption: `You finished ${points(lead)} points ahead of second.`,
      exit,
      cardTitle: 'I BEAT THE GROUP.',
    };
  }

  const best = Math.max(...rivals.map((row) => row.q));
  return {
    heading: 'They caught a better exit.',
    rank,
    caption: `You finished ${points(best - mine.q)} points behind the best.`,
    exit,
    cardTitle: 'THEY CAUGHT A BETTER EXIT.',
  };
}
