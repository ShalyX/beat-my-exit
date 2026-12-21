// Pure series standings: totals points across legs, ranks by competition rank.
export function standings(legs) {
  if (!Array.isArray(legs)) throw new TypeError('legs must be an array');
  const players = new Map();
  for (let legIndex = 0; legIndex < legs.length; legIndex++) {
    const rows = legs[legIndex];
    if (!Array.isArray(rows)) throw new TypeError('each leg must be an array of exit rows');
    const n = rows.length;
    for (const row of rows) {
      let player = players.get(row.seat);
      if (!player) {
        player = { name: row.name, seat: row.seat, total: 0, points: new Array(legs.length) };
        players.set(row.seat, player);
      }
      const points = n + 1 - row.rank;
      player.points[legIndex] = points;
      player.total += points;
    }
  }
  const sorted = [...players.values()].sort((a, b) => b.total - a.total || a.seat - b.seat);
  let rank = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0 || sorted[i].total !== sorted[i - 1].total) rank = i + 1;
    sorted[i].rank = rank;
  }
  return sorted.map(({ name, seat, total, rank, points }) => ({ name, seat, total, rank, points }));
}
