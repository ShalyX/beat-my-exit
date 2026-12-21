// Seat numbers are scoped to a single result. No browser identity enters the UI.
export function titleFor(view, row) {
  const award = view.reputations?.find(a => a.seat === row.seat);
  switch (award?.title) {
    case 'king': return `👑 The Exit King · ${award.wins} straight`;
    case 'diamond': return '💎 Diamond Hands';
    case 'liquidity': return '😭 The Liquidity Provider';
    default: return '';
  }
}

export function resultName(view, row) {
  const title = titleFor(view, row);
  return title ? `${row.name}, ${title}` : row.name;
}
