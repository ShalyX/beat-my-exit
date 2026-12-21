# Beat My Exit

**“You sold too early.” Easy to say when you can see the rest of the chart.**

[Play now](https://beat-my-exit.vercel.app/) · [Challenge a friend](https://beat-my-exit.vercel.app/new) · [Watch or download the 74-second demo](docs/Beat-My-Exit.mp4) · [MagicBlock callback on Solana devnet](https://explorer.solana.com/tx/41a55PzybVj2XZNnAPmxRFHBG21yBxDsVzUZwRLsz7Y8S16BUzqnVFCguL1BR46jcXTdGQUeAWf24cWQmVGRK5yX?cluster=devnet)

![Timi has sold at 112.91 points. Ada still has a decision to make.](docs/match.jpg)

A group chat game for 2–5 friends. Everyone gets the same historical Solana market replay, one minute of prices per second. You have 30 seconds to sell once. Highest exit wins. No wallet, no real trades, no prizes at stake.

## Try it as a judge

Open **Challenge your friends**, choose **Quick Match** and make an invite. Send the link to a friend, or open it in a private browser window with a second nickname. Keep the two sessions separate. Opening the link doesn't start a turn.

Start each turn when ready. Tap Sell at different times. If you wait out the clock, you get the closing price. Both exits appear together after the players finish. Open **How this chart was picked** and press **Verify devnet receipt**. Preview the result card to take the argument back to the group.

Want a tiebreaker? **The Gauntlet** scores three different markets by finishing position. Win three complete games in a row across rematches to earn **The Exit King**. A Gauntlet counts as one game.

On your own? **Laugh at Timi** starts the fictional story immediately. Solo uses a fixed replay, not a devnet draw.

## Who picks the chart?

The host shouldn't get to pick a chart they already know. Before the invite opens, the server commits to an ordered list of eligible replay hashes, a salt and the challenge settings. The [Solana consumer](vrf/src/lib.rs) requests randomness from MagicBlock VRF. The [hosted draw](hosted/devnet-draw.mjs) waits for the callback and the service checks the receipt. The returned randomness selects the replay from the committed list. If verification fails, the challenge can't open. There's no substitute random draw.

The [game server](app/server/rounds.mjs) releases elapsed quotes only. It times the first accepted exit using server receipt time, so network delay can affect a close call. VRF doesn't timestamp taps, prove who played or prevent someone from recognizing an old chart.

### Check the integration without creating a game

The video shows two demo sessions in a local CatFi/SOL match. Ada won 112.93 to 112.91. The separate **three/SOL** panel at the end refers to a hosted Quick Match on Solana devnet:

| Evidence | Solana Explorer |
| --- | --- |
| Beat My Exit consumer | [Program](https://explorer.solana.com/address/Eh1vUHaE2wDznwd84jVUuHmja1kwKKuMpVtLuPDdnFhM?cluster=devnet) |
| Randomness request | [Slot 535208216](https://explorer.solana.com/tx/5vcYbDcxRMYAKM7CvxVneBsrpL87hNZPzKBw4ReAhCbWx7TGGvnv8biJUfRBQr46WvAvA1EG5ReiXfPjAHcfsKJH?cluster=devnet) |
| MagicBlock callback | [Slot 535208220](https://explorer.solana.com/tx/41a55PzybVj2XZNnAPmxRFHBG21yBxDsVzUZwRLsz7Y8S16BUzqnVFCguL1BR46jcXTdGQUeAWf24cWQmVGRK5yX?cluster=devnet) |

From the repository root, use Node.js 26 and npm. No signing key or wallet is needed. The last command makes read-only requests to the Solana devnet RPC.

```sh
npm ci --prefix vrf
npm test --prefix vrf
node vrf/check-receipt.mjs
```

The [verifier](vrf/devnet.mjs) checks the devnet genesis, round account, commitment, request and callback. This public receipt verifies the random draw, not the off-chain score or private replay selection. Players can check the selected replay in the game. A public RPC outage or pruned transaction history can prevent the live check.

## Build the solo game and run offline tests

```sh
npm ci --prefix app
npm run build --prefix app
npm test --prefix app
```

Open `app/dist/index.html` directly. To test hosted transaction handling with offline fixtures, install the `vrf` dependencies above, then run:

```sh
npm ci --prefix hosted
node --test hosted/devnet-draw.test.mjs
```

This is a review snapshot, not a deployment bundle. It includes the client, game rules, hosted request handling, Rust consumer, verifier and tests. The multiplayer service requires private replay data and storage. Publishing the full bank would let players look up prices before selling. Play multiplayer on the [hosted build](https://beat-my-exit.vercel.app/new). Don't serve this directory as a website.

Historical market data: [GeckoTerminal](https://www.geckoterminal.com/solana). Points start at 100. The solo sample is in `noah-replay-2026-12-17.csv`. Font licenses are in `app/assets`. The demo uses the game's original Oya soundtrack. AI tools assisted with implementation, testing and demo production.
