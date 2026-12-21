// Hosted devnet draw: validate the pinned devnet state, simulate bounded spend,
// send the exact commitment request once, then read back the finalized settlement.
import bs58 from 'bs58';
import { PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import { PROGRAM, VRF, QUEUE, requestIx, verifyDevnet } from '../vrf/devnet.mjs';

export { verifyDevnet };
export const DRAW_TIMEOUT_MS = 39_000;
export const MAX_DEBIT_LAMPORTS = 2_000_000;
export const POLL_INTERVAL_MS = 500;

const GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const FINALIZED = 'finalized';
const HEX32 = /^[0-9a-f]{64}$/;
const END = Buffer.from('BME/end1');
const ROUND_SIZE = 160;
const SIGNATURE_LIMIT = 1000;
const MAX_SIGNATURE_PAGES = 20;
const TIMEOUT = 'Timed out waiting for the finalized VRF draw';
const REQUIRED_RPC = [
  'getGenesisHash',
  'getAccountInfo',
  'getMinimumBalanceForRentExemption',
  'getLatestBlockhash',
  'simulateTransaction',
  'sendRawTransaction',
  'getSignaturesForAddress',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isSignature(value) {
  if (typeof value !== 'string') return false;
  try {
    return bs58.decode(value).length === 64;
  } catch {
    return false;
  }
}

function toBigInt(value) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
  return null;
}

function keyOf(value) {
  if (value == null) return null;
  try {
    if (typeof value === 'string') return new PublicKey(value);
    if (typeof value.toBase58 === 'function') return new PublicKey(value.toBase58());
    return new PublicKey(value);
  } catch {
    return null;
  }
}

function sameKey(left, right) {
  return Boolean(left && right) && left.toBase58() === right.toBase58();
}

function ownerKey(info) {
  try {
    if (!info || info.owner == null) return null;
    return keyOf(info.owner);
  } catch {
    return null;
  }
}

// Never attach the caught error: RPC errors can contain endpoints or credentials.
async function checked(message, fn) {
  try {
    return await fn();
  } catch {
    throw new Error(message);
  }
}

function onlyRequestIx(tx, expected) {
  if (!tx || !tx.feePayer || !sameKey(tx.feePayer, expected.keys[0].pubkey)) return false;
  if (!Array.isArray(tx.instructions) || tx.instructions.length !== 1) return false;
  const actual = tx.instructions[0];
  if (!actual?.programId || !sameKey(actual.programId, PROGRAM)) return false;
  if (!Buffer.from(actual.data ?? []).equals(expected.data)) return false;
  if (!Array.isArray(actual.keys) || actual.keys.length !== expected.keys.length) return false;
  return expected.keys.every((key, index) => {
    const other = actual.keys[index];
    return (
      sameKey(other?.pubkey, key.pubkey) &&
      other.isSigner === key.isSigner &&
      other.isWritable === key.isWritable
    );
  });
}

function parseSettled(info, payer, seed) {
  if (!info || typeof info !== 'object') return null;
  if (!sameKey(ownerKey(info), PROGRAM)) return null;
  let data;
  try {
    data = Buffer.from(info.data ?? []);
  } catch {
    return null;
  }
  if (data.length !== ROUND_SIZE) return null;
  if (!data.subarray(0, 8).equals(END)) return null;
  if (!data.subarray(8, 40).equals(payer.toBuffer())) return null;
  if (!data.subarray(40, 72).equals(seed)) return null;
  if (!data.subarray(72, 104).equals(QUEUE.toBuffer())) return null;
  const requestSlot = data.readBigUInt64LE(104);
  const settleSlot = data.readBigUInt64LE(120);
  if (settleSlot <= requestSlot) return null;
  return {
    requestSlot,
    settleSlot,
    randomness: Buffer.from(data.subarray(128, 160)).toString('hex'),
  };
}

async function waitForSettlement(connection, round, payer, seed, deadline) {
  for (;;) {
    if (Date.now() >= deadline) throw new Error(TIMEOUT);
    let info = null;
    try {
      info = await connection.getAccountInfo(round, FINALIZED);
    } catch {
      info = null;
    }
    if (Date.now() >= deadline) throw new Error(TIMEOUT);
    const settled = parseSettled(info, payer, seed);
    if (settled) return settled;
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error(TIMEOUT);
    await sleep(Math.min(POLL_INTERVAL_MS, remaining));
  }
}

async function selectSignatures(connection, round, requestSlot, settleSlot, sentRequest, deadline) {
  const found = { request: null, fulfill: null };
  const seenCursors = new Set();
  let before;

  for (let page = 0; page < MAX_SIGNATURE_PAGES; page += 1) {
    if (Date.now() >= deadline) throw new Error(TIMEOUT);
    const options = { limit: SIGNATURE_LIMIT, commitment: FINALIZED };
    if (before) options.before = before;
    const entries = await checked('Could not read round signature history', () =>
      connection.getSignaturesForAddress(round, options),
    );
    if (!Array.isArray(entries)) throw new Error('Invalid round signature history');
    if (entries.length === 0) break;

    for (const entry of entries) {
      if (!entry || !isSignature(entry.signature)) continue;
      if (entry.err != null) continue;
      if (entry.confirmationStatus && entry.confirmationStatus !== FINALIZED) continue;
      const slot = toBigInt(entry.slot);
      if(slot!==requestSlot && slot!==settleSlot) continue;
      if(slot===requestSlot && entry.signature!==sentRequest) continue;
      const live=await checked('Transaction read failed',()=>connection.getTransaction(entry.signature,{commitment:FINALIZED,maxSupportedTransactionVersion:0}));
      if(!live?.meta || live.meta.err!=null || toBigInt(live.slot)!==slot) continue;
      if (slot === requestSlot) {
        // Prefer the exact signature returned for our single send when listed.
        if (!found.request || entry.signature === sentRequest) found.request = entry.signature;
      } else if (slot === settleSlot) {
        if (!found.fulfill) found.fulfill = entry.signature;
      }
    }

    if (found.request && found.fulfill) break;
    if (entries.length < SIGNATURE_LIMIT) break;
    const last = entries[entries.length - 1];
    const lastSlot = toBigInt(last?.slot);
    if (lastSlot !== null && lastSlot < requestSlot) break;
    if (!last?.signature || seenCursors.has(last.signature) || last.signature === before) break;
    seenCursors.add(last.signature);
    before = last.signature;
  }

  if (found.request!==sentRequest || !found.fulfill) {
    throw new Error('Settled round is missing a successful request or fulfill signature');
  }
  return found;
}

export async function draw(commitment, options = {}) {
  const { connection, signer } = options ?? {};
  if (typeof commitment !== 'string' || !HEX32.test(commitment)) {
    throw new TypeError('commitment must be 32 lowercase hex bytes');
  }
  const payer = keyOf(signer?.publicKey);
  if (
    !signer ||
    !payer ||
    !(signer.secretKey instanceof Uint8Array) ||
    signer.secretKey.length !== 64
  ) {
    throw new TypeError('draw requires a Solana web3 Keypair signer');
  }
  if (!connection || REQUIRED_RPC.some((name) => typeof connection[name] !== 'function')) {
    throw new TypeError('draw requires an injected RPC connection');
  }

  const deadline = Date.now() + DRAW_TIMEOUT_MS;
  const ix = requestIx(payer, commitment);
  const seed = Buffer.from(commitment, 'hex');
  const round = ix.keys[1].pubkey;

  const genesis = await checked('Devnet genesis check failed', () => connection.getGenesisHash());
  if (genesis !== GENESIS) throw new Error('RPC is not pinned Solana devnet');

  const programInfo = await checked('Program account check failed', () =>
    connection.getAccountInfo(PROGRAM, FINALIZED),
  );
  if (!programInfo || programInfo.executable !== true) {
    throw new Error('Pinned program is not executable');
  }

  const queueInfo = await checked('Queue account check failed', () =>
    connection.getAccountInfo(QUEUE, FINALIZED),
  );
  if (!sameKey(ownerKey(queueInfo), VRF)) {
    throw new Error('Pinned queue owner does not match the VRF program');
  }

  const rentFloor = await checked('Rent floor check failed', () =>
    connection.getMinimumBalanceForRentExemption(0, FINALIZED),
  );
  if (!Number.isSafeInteger(rentFloor) || rentFloor <= 0) {
    throw new Error('Rent floor check returned an invalid value');
  }

  const latest = await checked('Recent blockhash check failed', () =>
    connection.getLatestBlockhash(FINALIZED),
  );
  if (!latest || typeof latest.blockhash !== 'string' || latest.blockhash.length === 0) {
    throw new Error('Recent blockhash check returned an invalid value');
  }

  let tx;
  try {
    tx = new Transaction({ feePayer: payer, recentBlockhash: latest.blockhash });
    tx.add(ix);
  } catch {
    throw new Error('Could not build the commitment request');
  }
  if (!onlyRequestIx(tx, ix)) {
    throw new Error('Draw transaction must contain only the commitment request instruction');
  }
  try {
    tx.sign({ publicKey: payer, secretKey: signer.secretKey });
  } catch {
    throw new Error('Could not sign the commitment request');
  }
  if (
    !Array.isArray(tx.signatures) ||
    !tx.signatures.some((entry) => sameKey(entry.publicKey, payer) && entry.signature.length === 64)
  ) {
    throw new Error('Could not sign the commitment request');
  }

  // web3.js 1.98 treats a legacy Transaction's second simulate argument as
  // signers, not config; it supplies finalized commitment via the connection.
  const wire=tx.serialize();
  const simulation = await checked('Draw simulation failed', () =>
    connection.simulateTransaction(VersionedTransaction.deserialize(wire), {sigVerify:true,commitment:'confirmed'}),
  );
  const value = simulation?.value;
  if (!value || value.err != null) throw new Error('Draw simulation rejected the request');
  const pre = value.preBalances;
  const post = value.postBalances;
  if (!Array.isArray(pre) || !Array.isArray(post) || pre.length === 0 || post.length === 0) {
    throw new Error('Draw simulation returned no balances');
  }
  const preBalance = pre[0];
  const postBalance = post[0];
  if (
    !Number.isSafeInteger(preBalance) ||
    !Number.isSafeInteger(postBalance) ||
    preBalance < 0 ||
    postBalance < 0
  ) {
    throw new Error('Draw simulation returned invalid balances');
  }
  const debit = preBalance - postBalance;
  if (debit <= 0 || debit > MAX_DEBIT_LAMPORTS) {
    throw new Error('Simulated debit is outside the 2000000 lamport bound');
  }
  if (postBalance < rentFloor) {
    throw new Error('Simulated balance is below the rent floor');
  }

  // Send only the same signed bytes; preflight remains enabled.
  if(Date.now()>=deadline)throw Error(TIMEOUT);
  let sentRequest;
  try { sentRequest = await checked('Draw send failed', () =>
    connection.sendRawTransaction(wire,{skipPreflight:false,preflightCommitment:'confirmed',maxRetries:2}),
  ); } catch { throw new Error('Devnet send failed before receipt confirmation.'); }
  if (!isSignature(sentRequest)||sentRequest!==bs58.encode(tx.signature)) {
    throw new Error('Devnet draw send returned an invalid signature');
  }

  const settled = await waitForSettlement(connection, round, payer, seed, deadline);
  const signatures = await selectSignatures(
    connection,
    round,
    settled.requestSlot,
    settled.settleSlot,
    sentRequest,
    deadline,
  );

  // Shape consumed by verifyDevnet; the caller verifies the receipt.
  return {
    network: 'devnet',
    program: PROGRAM.toBase58(),
    payer: payer.toBase58(),
    round: round.toBase58(),
    commitment,
    randomness: settled.randomness,
    request: signatures.request,
    fulfill: signatures.fulfill,
  };
}