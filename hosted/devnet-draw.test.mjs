import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  Keypair, Transaction, VersionedTransaction,
  Message,
  MessageV0,
  PublicKey,
  SYSVAR_SLOT_HASHES_PUBKEY,
  SystemProgram,
} from '@solana/web3.js';
import bs58 from 'bs58';
import { requestIx } from '../vrf/devnet.mjs';
import {
  MAX_DEBIT_LAMPORTS,
  DRAW_TIMEOUT_MS,
  POLL_INTERVAL_MS,
  draw,
  verifyDevnet,
} from './devnet-draw.mjs';

const GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const ASK = Buffer.from('BME/ask1');
const END = Buffer.from('BME/end1');
const SLOT_HASHES = SYSVAR_SLOT_HASHES_PUBKEY;
const PROGRAM = new PublicKey('Eh1vUHaE2wDznwd84jVUuHmja1kwKKuMpVtLuPDdnFhM');
const QUEUE = new PublicKey('Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh');
const VRF = new PublicKey('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz');
const LOADER = SystemProgram.programId;

const KEYPAIR = Keypair.fromSeed(Buffer.alloc(32, 7));
const payer = KEYPAIR.publicKey;
const oracle = new PublicKey(Buffer.alloc(32, 2));
const commitment = createHash('sha256').update('hosted devnet draw test').digest('hex');
const seed = Buffer.from(commitment, 'hex');
const round = PublicKey.findProgramAddressSync(
  [Buffer.from('exit'), payer.toBuffer(), seed],
  PROGRAM,
)[0];
const identity = PublicKey.findProgramAddressSync([Buffer.from('identity')], PROGRAM)[0];
const scopedIdentity = PublicKey.findProgramAddressSync(
  [Buffer.from('identity'), PROGRAM.toBuffer()],
  VRF,
)[0];
const oracleData = PublicKey.findProgramAddressSync(
  [Buffer.from('oracle'), oracle.toBuffer()],
  VRF,
)[0];

const sha = (bytes) => createHash('sha256').update(bytes).digest();
const u32 = (value) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
};
const u64 = (value) => {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(value));
  return bytes;
};

const proofBytes = Buffer.from(Array.from({ length: 128 }, (_, index) => (index * 37 + 11) & 255));
const randomness = sha(proofBytes.subarray(0, 32));
const requestSlot = 534965626;
const settleSlot = 534965628;
const requestTime = 1797471582;
const blockhash = bs58.encode(Buffer.alloc(32, 8));
const canonical = new Transaction({ feePayer: payer, recentBlockhash: blockhash })
  .add(requestIx(payer, commitment));
canonical.sign(KEYPAIR);
const requestSignature = bs58.encode(canonical.signature);
const fulfillSignature = bs58.encode(Buffer.alloc(64, 4));
const failedLaterSignature = bs58.encode(Buffer.alloc(64, 5));
const failedFulfillSignature = bs58.encode(Buffer.alloc(64, 6));
const SENTINEL = 'SENTINEL-SECRET-API-KEY';

function settledData({
  prefix = END,
  payerKey = payer,
  seedValue = seed,
  queue = QUEUE,
  requestSlotValue = requestSlot,
  timeValue = requestTime,
  settleSlotValue = settleSlot,
  randomnessValue = randomness,
} = {}) {
  const data = Buffer.alloc(160);
  prefix.copy(data, 0);
  payerKey.toBuffer().copy(data, 8);
  seedValue.copy(data, 40);
  queue.toBuffer().copy(data, 72);
  data.writeBigUInt64LE(BigInt(requestSlotValue), 104);
  data.writeBigInt64LE(BigInt(timeValue), 112);
  data.writeBigUInt64LE(BigInt(settleSlotValue), 120);
  randomnessValue.copy(data, 128);
  return data;
}

function requestCpiData() {
  return Buffer.concat([
    u64(10),
    seed,
    PROGRAM.toBuffer(),
    u32(END.length),
    END,
    u32(1),
    round.toBuffer(),
    Buffer.from([0, 1]),
    u32(seed.length),
    seed,
  ]);
}

function fulfillData() {
  return Buffer.concat([u64(4), Buffer.alloc(32, 0x42), proofBytes]);
}

function consumerCpiData() {
  return Buffer.concat([END, randomness, seed]);
}

const requestMessage = new MessageV0({
  header: {
    numRequiredSignatures: 1,
    numReadonlySignedAccounts: 0,
    numReadonlyUnsignedAccounts: 3,
  },
  staticAccountKeys: [payer, identity, SystemProgram.programId, SLOT_HASHES],
  recentBlockhash: '11111111111111111111111111111111',
  compiledInstructions: [
    {
      programIdIndex: 7,
      accountKeyIndexes: [0, 4, 1, 5, 2, 3, 6],
      data: Buffer.concat([ASK, seed]),
    },
  ],
  addressTableLookups: [
    {
      accountKey: new PublicKey(Buffer.alloc(32, 9)),
      writableIndexes: [0, 1],
      readonlyIndexes: [0, 1],
    },
  ],
});
const loadedAddresses = { writable: [round, QUEUE], readonly: [VRF, PROGRAM] };
const requestTx = {
  slot: requestSlot,
  blockTime: requestTime,
  meta: {
    err: null,
    fee: 5000,
    preBalances: [],
    postBalances: [],
    innerInstructions: [
      {
        index: 0,
        instructions: [
          {
            programIdIndex: 6,
            accounts: [0, 1, 5, 2, 3],
            data: bs58.encode(requestCpiData()),
          },
        ],
      },
    ],
    loadedAddresses,
    logMessages: [],
  },
  transaction: { message: requestMessage, signatures: [requestSignature] },
  version: 0,
};

const fulfillMessage = new Message({
  header: {
    numRequiredSignatures: 1,
    numReadonlySignedAccounts: 0,
    numReadonlyUnsignedAccounts: 4,
  },
  accountKeys: [oracle, round, QUEUE, scopedIdentity, oracleData, PROGRAM, VRF],
  recentBlockhash: '11111111111111111111111111111111',
  instructions: [
    {
      programIdIndex: 6,
      accounts: [0, 3, 4, 2, 5, 1],
      data: bs58.encode(fulfillData()),
    },
  ],
});
const fulfillTx = {
  slot: settleSlot,
  blockTime: requestTime + 3,
  meta: {
    err: null,
    fee: 5000,
    preBalances: [],
    postBalances: [],
    innerInstructions: [
      {
        index: 0,
        instructions: [
          {
            programIdIndex: 5,
            accounts: [3, 1],
            data: bs58.encode(consumerCpiData()),
          },
        ],
      },
    ],
    loadedAddresses: { writable: [], readonly: [] },
    logMessages: [],
  },
  transaction: { message: fulfillMessage, signatures: [fulfillSignature] },
  version: 'legacy',
};

const account = (data, owner = PROGRAM) => ({
  data,
  owner,
  executable: false,
  lamports: 1_000_000,
  rentEpoch: 0,
});

function defaultSignatures() {
  return [
    { signature: failedLaterSignature, slot: settleSlot + 4, err: { InstructionError: [0, { Custom: 1 }] } },
    { signature: failedFulfillSignature, slot: settleSlot, err: { InstructionError: [0, { Custom: 1 }] } },
    { signature: fulfillSignature, slot: settleSlot, err: null },
    { signature: requestSignature, slot: requestSlot, err: null },
  ];
}

function createFake() {
  const f = {
    calls: [],
    genesis: GENESIS,
    program: { ...account(Buffer.alloc(0), LOADER), executable: true },
    queue: account(Buffer.alloc(0), VRF),
    rentFloor: 890_880,
    roundSequence: [account(settledData())],
    roundCount: 0,
    blockhash,
    simulation: { value: { err: null, preBalances: [5_000_000], postBalances: [3_000_000], logs: [] } },
    sendSignature: requestSignature,
    signatures: defaultSignatures(),
    transactions: new Map([
      [requestSignature, requestTx],
      [fulfillSignature, fulfillTx],
    ]),
    errors: {},
    failOnce: {},
  };
  function trip(method) {
    if (Object.prototype.hasOwnProperty.call(f.failOnce, method)) {
      const error = f.failOnce[method];
      delete f.failOnce[method];
      throw error;
    }
    if (f.errors[method]) throw f.errors[method];
  }
  f.connection = {
    async getGenesisHash() {
      f.calls.push({ method: 'getGenesisHash' });
      trip('getGenesisHash');
      return f.genesis;
    },
    async getAccountInfo(pubkey, commitmentArg) {
      const key = pubkey.toBase58();
      f.calls.push({ method: 'getAccountInfo', pubkey: key, commitment: commitmentArg });
      trip('getAccountInfo');
      if (pubkey.equals(PROGRAM)) return f.program;
      if (pubkey.equals(QUEUE)) return f.queue;
      if (pubkey.equals(round)) {
        const index = Math.min(f.roundCount++, f.roundSequence.length - 1);
        const entry = f.roundSequence[index];
        return typeof entry === 'function' ? entry() : entry;
      }
      return null;
    },
    async getMinimumBalanceForRentExemption(size, commitmentArg) {
      f.calls.push({ method: 'getMinimumBalanceForRentExemption', size, commitment: commitmentArg });
      trip('getMinimumBalanceForRentExemption');
      return f.rentFloor;
    },
    async getLatestBlockhash(commitmentArg) {
      f.calls.push({ method: 'getLatestBlockhash', commitment: commitmentArg });
      trip('getLatestBlockhash');
      return { blockhash: f.blockhash, lastValidBlockHeight: 1000 };
    },
    async simulateTransaction(tx, config) {
      f.calls.push({ method: 'simulateTransaction', tx, config, bytes: Buffer.from(tx.serialize()) });
      trip('simulateTransaction');
      return f.simulation;
    },
    async sendTransaction(tx, signers, options) {
      f.calls.push({ method: 'sendTransaction', tx, signers, options });
      trip('sendTransaction');
      return f.sendSignature;
    },
    async sendRawTransaction(bytes, options) {
      const tx = Transaction.from(bytes);
      f.calls.push({ method: 'sendRawTransaction', tx, options, bytes: Buffer.from(bytes) });
      trip('sendRawTransaction');
      return f.sendSignature;
    },
    async getSignaturesForAddress(address, options) {
      f.calls.push({ method: 'getSignaturesForAddress', address: address.toBase58(), options });
      trip('getSignaturesForAddress');
      let list = f.signatures;
      if (options?.before) {
        const index = list.findIndex((entry) => entry.signature === options.before);
        list = index < 0 ? [] : list.slice(index + 1);
      }
      const limit = Number.isInteger(options?.limit) ? options.limit : 1000;
      return list.slice(0, limit);
    },
    async getTransaction(signature, config) {
      f.calls.push({ method: 'getTransaction', signature, config });
      trip('getTransaction');
      return f.transactions.get(signature) ?? null;
    },
  };
  f.count = (method) => f.calls.filter((call) => call.method === method).length;
  f.sendCount = () => f.count('sendTransaction') + f.count('sendRawTransaction');
  f.named = (method) => f.calls.filter((call) => call.method === method);
  return f;
}

function assertFinalizedReads(f) {
  const reads = f.named('getTransaction');
  assert.deepEqual(reads.map(r => r.signature).sort(), [requestSignature, fulfillSignature].sort());
  for (const { config } of reads) {
    assert.deepEqual(config, { commitment: 'finalized', maxSupportedTransactionVersion: 0 });
  }
}

function expectedProof() {
  return {
    network: 'devnet',
    program: PROGRAM.toBase58(),
    payer: payer.toBase58(),
    round: round.toBase58(),
    commitment,
    randomness: randomness.toString('hex'),
    request: requestSignature,
    fulfill: fulfillSignature,
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
async function advancePolls(t, ticks) {
  for (let index = 0; index < ticks; index += 1) {
    await flush();
    t.mock.timers.tick(POLL_INTERVAL_MS);
  }
  await flush();
}

test('pins the devnet draw budget and polling constants', () => {
  assert.equal(MAX_DEBIT_LAMPORTS, 2_000_000);
  assert.equal(DRAW_TIMEOUT_MS, 39_000);
  assert.ok(POLL_INTERVAL_MS > 0 && POLL_INTERVAL_MS <= 1000);
});

test('draw validates genesis, program, queue, simulation and sends the commitment request exactly once', async () => {
  const f = createFake();
  const proof = await draw(commitment, { connection: f.connection, signer: KEYPAIR });
  assert.deepEqual(proof, expectedProof());

  assert.equal(f.count('getGenesisHash'), 1);
  const accountChecks = f.named('getAccountInfo');
  assert.ok(accountChecks.every((call) => call.commitment === 'finalized'));
  assert.ok(accountChecks.some((call) => call.pubkey === PROGRAM.toBase58()));
  assert.ok(accountChecks.some((call) => call.pubkey === QUEUE.toBase58()));

  const rentCalls = f.named('getMinimumBalanceForRentExemption');
  assert.equal(rentCalls.length, 1);
  assert.equal(rentCalls[0].size, 0);
  assert.equal(rentCalls[0].commitment, 'finalized');
  assert.equal(f.named('getLatestBlockhash')[0].commitment, 'finalized');

  const simulations = f.named('simulateTransaction');
  assert.equal(simulations.length, 1);
  const [simulation] = simulations;
  assert.ok(simulation.tx instanceof VersionedTransaction);
  assert.deepEqual(simulation.config, { sigVerify: true, commitment: 'confirmed' });
  assert.deepEqual(simulation.bytes, canonical.serialize());

  assert.equal(f.count('sendTransaction'), 0);
  const sends = f.named('sendRawTransaction');
  assert.equal(sends.length, 1);
  const [send] = sends;
  assert.deepEqual(send.options, { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 2 });
  assert.deepEqual(send.bytes, simulation.bytes);
  const tx = send.tx;
  assert.ok(tx.verifySignatures());
  assert.equal(proof.request, bs58.encode(tx.signature));
  assert.ok(tx.feePayer.equals(payer));
  assert.equal(tx.instructions.length, 1);
  assert.ok(tx.instructions[0].programId.equals(PROGRAM));
  assert.deepEqual(tx.instructions[0].data, Buffer.concat([ASK, seed]));
  assert.deepEqual(
    tx.instructions[0].keys.map((key) => [key.pubkey.toBase58(), key.isSigner, key.isWritable]),
    [
      [payer.toBase58(), true, true],
      [round.toBase58(), false, true],
      [identity.toBase58(), false, false],
      [QUEUE.toBase58(), false, true],
      [SystemProgram.programId.toBase58(), false, false],
      [SLOT_HASHES.toBase58(), false, false],
      [VRF.toBase58(), false, false],
    ],
  );
  assert.equal(tx.signatures.length, 1);
  assert.ok(tx.signatures[0].publicKey.equals(payer));
  assert.equal(tx.signatures[0].signature.length, 64);

  const methods = f.calls.map((call) => call.method);
  assert.ok(methods.indexOf('simulateTransaction') < methods.indexOf('sendRawTransaction'));

  const polls = accountChecks.filter((call) => call.pubkey === round.toBase58());
  assert.equal(polls.length, 1);
  const history = f.named('getSignaturesForAddress');
  assert.equal(history.length, 1);
  assert.equal(history[0].address, round.toBase58());
  assert.equal(history[0].options.limit, 1000);
  assert.equal(history[0].options.commitment, 'finalized');

  // Draw checks the finalized transaction metadata; the caller then verifies the full receipt.
  assert.equal(f.count('getGenesisHash'), 1);
  assertFinalizedReads(f);
  assert.equal(await verifyDevnet(proof, f.connection), true);
  assert.equal(f.count('getGenesisHash'), 2);
  assert.equal(f.count('getTransaction'), 4);
});

test('draw rejects malformed commitments and missing connection or signer before any RPC', async () => {
  const f = createFake();
  for (const bad of ['', '0', '0'.repeat(63), '0'.repeat(65), 'A'.repeat(64), null, 7]) {
    await assert.rejects(draw(bad, { connection: f.connection, signer: KEYPAIR }), /commitment/i);
  }
  await assert.rejects(draw(commitment, { connection: null, signer: KEYPAIR }), /connection/i);
  await assert.rejects(draw(commitment, { connection: {}, signer: KEYPAIR }), /connection/i);
  await assert.rejects(draw(commitment, { connection: f.connection, signer: null }), /signer/i);
  await assert.rejects(
    draw(commitment, { connection: f.connection, signer: { publicKey: payer } }),
    /signer/i,
  );
  assert.equal(f.calls.length, 0);
});

test('draw rejects the wrong genesis before simulation or send', async () => {
  const f = createFake();
  f.genesis = '11111111111111111111111111111111';
  await assert.rejects(draw(commitment, { connection: f.connection, signer: KEYPAIR }), /devnet/i);
  assert.equal(f.count('simulateTransaction'), 0);
  assert.equal(f.sendCount(), 0);
  assert.equal(f.count('getSignaturesForAddress'), 0);
});

test('draw requires the pinned program executable and the queue owned by the pinned VRF program', async () => {
  const cases = [
    ['program not executable', (f) => { f.program = { ...f.program, executable: false }; }, /program/i],
    ['program missing', (f) => { f.program = null; }, /program/i],
    ['queue wrong owner', (f) => { f.queue = { ...f.queue, owner: PROGRAM }; }, /queue/i],
    ['queue missing', (f) => { f.queue = null; }, /queue/i],
  ];
  for (const [label, mutate, pattern] of cases) {
    const f = createFake();
    mutate(f);
    await assert.rejects(draw(commitment, { connection: f.connection, signer: KEYPAIR }), pattern, label);
    assert.equal(f.count('simulateTransaction'), 0, label);
    assert.equal(f.sendCount(), 0, label);
  }
});

test('draw enforces the simulated 2000000 lamport debit bound and rent floor before sending', async () => {
  const rejectCases = [
    ['simulation error', (f) => { f.simulation = { value: { err: { InstructionError: [0, { Custom: 1 }] } } }; }, /simulation/i],
    ['debit over bound', (f) => { f.simulation = { value: { err: null, preBalances: [5_000_000], postBalances: [2_999_999] } }; }, /debit/i],
    ['below rent floor', (f) => { f.rentFloor = 890_880; f.simulation = { value: { err: null, preBalances: [1_000_000], postBalances: [890_879] } }; }, /rent floor/i],
    ['missing balances', (f) => { f.simulation = { value: { err: null } }; }, /balances/i],
    ['negative balances', (f) => { f.simulation = { value: { err: null, preBalances: [-1], postBalances: [0] } }; }, /balances/i],
  ];
  for (const [label, mutate, pattern] of rejectCases) {
    const f = createFake();
    mutate(f);
    await assert.rejects(draw(commitment, { connection: f.connection, signer: KEYPAIR }), pattern, label);
    assert.equal(f.count('simulateTransaction'), 1, label);
    assert.equal(f.sendCount(), 0, label);
    assert.equal(f.count('getSignaturesForAddress'), 0, label);
  }

  const zeroRent = createFake();
  zeroRent.rentFloor = 0;
  await assert.rejects(draw(commitment, { connection: zeroRent.connection, signer: KEYPAIR }), /rent floor/i);
  assert.equal(zeroRent.count('simulateTransaction'), 0);
  assert.equal(zeroRent.sendCount(), 0);

  const f = createFake();
  f.rentFloor = 890_880;
  f.simulation = { value: { err: null, preBalances: [3_000_000], postBalances: [1_000_000] } };
  const proof = await draw(commitment, { connection: f.connection, signer: KEYPAIR });
  assert.equal(proof.request, requestSignature);
  assert.equal(f.sendCount(), 1);
});

test('draw sends exactly once and reports sanitized errors without retrying', async () => {
  let f = createFake();
  const refused = new Error(`send refused https://devnet.example/?api-key=${SENTINEL}`);
  f.errors = { sendTransaction: refused, sendRawTransaction: refused };
  const sendError = await draw(commitment, { connection: f.connection, signer: KEYPAIR }).then(
    () => null,
    (error) => error,
  );
  assert.ok(sendError);
  assert.match(sendError.message, /send/i);
  assert.ok(!sendError.message.includes(SENTINEL));
  assert.ok(!sendError.message.includes('https://'));
  assert.equal(f.sendCount(), 1);
  assert.equal(f.count('simulateTransaction'), 1);
  assert.equal(f.count('getSignaturesForAddress'), 0);
  assert.equal(f.count('getTransaction'), 0);

  f = createFake();
  f.errors = { simulateTransaction: new Error(`simulate failed ${SENTINEL}`) };
  const simError = await draw(commitment, { connection: f.connection, signer: KEYPAIR }).then(
    () => null,
    (error) => error,
  );
  assert.ok(simError);
  assert.match(simError.message, /simulation/i);
  assert.ok(!simError.message.includes(SENTINEL));
  assert.equal(f.sendCount(), 0);

  f = createFake();
  f.errors = { getGenesisHash: new Error(`genesis failed ${SENTINEL}`) };
  const genesisError = await draw(commitment, { connection: f.connection, signer: KEYPAIR }).then(
    () => null,
    (error) => error,
  );
  assert.ok(genesisError);
  assert.match(genesisError.message, /genesis/i);
  assert.ok(!genesisError.message.includes(SENTINEL));
  assert.equal(f.count('simulateTransaction'), 0);
  assert.equal(f.sendCount(), 0);

  f = createFake();
  f.sendSignature = 'not-a-signature';
  await assert.rejects(draw(commitment, { connection: f.connection, signer: KEYPAIR }), /signature/i);
  assert.equal(f.sendCount(), 1);
});

test('draw polls finalized until the settled BME/end1 account is valid, ignoring pending or tampered replies', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const f = createFake();
  f.roundSequence = [
    account(settledData({ prefix: ASK })),
    account(settledData(), VRF),
    account(settledData({ payerKey: oracle })),
    account(settledData({ seedValue: Buffer.alloc(32, 9) })),
    account(settledData({ queue: VRF })),
    account(settledData({ settleSlotValue: requestSlot })),
    () => { throw new Error(`transient ${SENTINEL}`); },
    account(settledData()),
  ];
  const pending = draw(commitment, { connection: f.connection, signer: KEYPAIR });
  const outcome = pending.then((value) => value, (error) => error);
  await advancePolls(t, 7);
  const proof = await outcome;
  assert.ok(!(proof instanceof Error));
  assert.deepEqual(proof, expectedProof());
  const polls = f.named('getAccountInfo').filter((call) => call.pubkey === round.toBase58());
  assert.equal(polls.length, 8);
  assert.ok(polls.every((call) => call.commitment === 'finalized'));
  assert.equal(f.sendCount(), 1);
});

test('draw pages past failed later signatures and ignores failed attempts at the draw slots', async () => {
  const f = createFake();
  const failedLater = Array.from({ length: 1000 }, (_, index) => {
    const bytes = Buffer.alloc(64);
    bytes.writeUInt32BE(index + 100, 0);
    return {
      signature: bs58.encode(bytes),
      slot: settleSlot + 5000 - index,
      err: { InstructionError: [0, { Custom: 1 }] },
    };
  });
  const failedRequest = {
    signature: bs58.encode(Buffer.alloc(64, 7)),
    slot: requestSlot,
    err: { InstructionError: [0, { Custom: 1 }] },
  };
  f.signatures = [
    ...failedLater,
    { signature: failedFulfillSignature, slot: settleSlot, err: { InstructionError: [0, { Custom: 2 }] } },
    { signature: fulfillSignature, slot: settleSlot, err: null },
    failedRequest,
    { signature: requestSignature, slot: requestSlot, err: null },
  ];
  const proof = await draw(commitment, { connection: f.connection, signer: KEYPAIR });
  assert.deepEqual(proof, expectedProof());
  const history = f.named('getSignaturesForAddress');
  assert.equal(history.length, 2);
  assert.equal(history[0].options.limit, 1000);
  assert.equal(history[0].options.before, undefined);
  assert.equal(history[1].options.before, failedLater.at(-1).signature);
  assert.ok(history.every((call) => call.options.commitment === 'finalized'));
  assertFinalizedReads(f);
  assert.equal(await verifyDevnet(proof, f.connection), true);
  assert.equal(f.count('getTransaction'), 4);
});

test('draw sends once with preflight even if only the raw sender is available', async () => {
  const f = createFake();
  delete f.connection.sendTransaction;
  const proof = await draw(commitment, { connection: f.connection, signer: KEYPAIR });
  assert.deepEqual(proof, expectedProof());
  assert.equal(f.sendCount(), 1);
  const [send] = f.named('sendRawTransaction');
  assert.deepEqual(send.options, { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 2 });
  assert.deepEqual(send.bytes, canonical.serialize());
});

test('draw rejects an RPC with only a sender that may re-sign the request', async () => {
  const f = createFake();
  delete f.connection.sendRawTransaction;
  await assert.rejects(draw(commitment, { connection: f.connection, signer: KEYPAIR }), /RPC connection/i);
  assert.equal(f.calls.length, 0);
});

test('draw rejects when the settled round lacks a successful request or fulfill signature', async () => {
  const f = createFake();
  f.signatures = [
    { signature: failedLaterSignature, slot: settleSlot + 4, err: { InstructionError: [0, { Custom: 1 }] } },
    { signature: failedFulfillSignature, slot: settleSlot, err: { InstructionError: [0, { Custom: 1 }] } },
    { signature: requestSignature, slot: requestSlot, err: null },
  ];
  await assert.rejects(draw(commitment, { connection: f.connection, signer: KEYPAIR }), /successful/i);
  assert.equal(f.sendCount(), 1);
});

test('draw stops at the 39 second wall-clock limit without sending again or falling back', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const f = createFake();
  f.roundSequence = [account(settledData({ prefix: ASK }))];
  const pending = draw(commitment, { connection: f.connection, signer: KEYPAIR });
  const rejection = assert.rejects(pending, /timed out/i);
  await advancePolls(t, DRAW_TIMEOUT_MS / POLL_INTERVAL_MS);
  await rejection;
  assert.equal(Date.now(), DRAW_TIMEOUT_MS);
  assert.equal(f.sendCount(), 1);
  assert.equal(f.count('simulateTransaction'), 1);
  assert.equal(f.count('getGenesisHash'), 1);
  assert.equal(f.count('getSignaturesForAddress'), 0);
  assert.equal(f.count('getTransaction'), 0);
  const polls = f.named('getAccountInfo').filter((call) => call.pubkey === round.toBase58());
  assert.ok(polls.length >= 2 && polls.length <= DRAW_TIMEOUT_MS / POLL_INTERVAL_MS);
});

test('draw emits no console output', async (t) => {
  const spies = ['log', 'info', 'warn', 'error', 'debug'].map((name) =>
    t.mock.method(console, name),
  );
  const f = createFake();
  await draw(commitment, { connection: f.connection, signer: KEYPAIR });
  for (const spy of spies) assert.equal(spy.mock.callCount(), 0);
});

// The sent signature must be the signature of the signed request,
// and both draw signatures must resolve to successful on-chain transactions.
const foreignSendSignature = bs58.encode(Buffer.alloc(64, 9));
const decoyRequestSignature = bs58.encode(Buffer.alloc(64, 10));

function cloneRequestTx(signature) {
  return {
    ...requestTx,
    meta: { ...requestTx.meta },
    transaction: { ...requestTx.transaction, signatures: [signature] },
  };
}

test('regression: a different valid-shape send signature rejects as invalid signature before settlement', async () => {
  const f = createFake();
  assert.equal(bs58.decode(foreignSendSignature).length, 64);
  assert.notEqual(foreignSendSignature, requestSignature);
  f.sendSignature = foreignSendSignature;

  await assert.rejects(
    draw(commitment, { connection: f.connection, signer: KEYPAIR }),
    /invalid signature/i,
  );
  assert.equal(f.sendCount(), 1);
  assert.equal(f.count('getSignaturesForAddress'), 0);
  assert.equal(f.count('getTransaction'), 0);
  const roundPolls = f.named('getAccountInfo').filter((call) => call.pubkey === round.toBase58());
  assert.equal(roundPolls.length, 0);
});

test('regression: a different successful same-slot request signature rejects as missing a successful request', async () => {
  const f = createFake();
  f.signatures = f.signatures.map((entry) =>
    entry.signature === requestSignature && entry.slot === requestSlot
      ? { signature: decoyRequestSignature, slot: requestSlot, err: null }
      : entry,
  );
  assert.ok(f.signatures.some((entry) => entry.signature === decoyRequestSignature && entry.err == null));
  assert.ok(!f.signatures.some((entry) => entry.signature === requestSignature));
  f.transactions.set(decoyRequestSignature, cloneRequestTx(decoyRequestSignature));

  await assert.rejects(
    draw(commitment, { connection: f.connection, signer: KEYPAIR }),
    /missing a successful/i,
  );
  assert.equal(f.sendCount(), 1);
  assert.deepEqual(f.named('getTransaction').map(call => call.signature), [fulfillSignature]);
});

for (const [kind, signature] of [['request', requestSignature], ['fulfill', fulfillSignature]]) {
  for (const [problem, change] of [
    ['missing', () => null],
    ['missing metadata', tx => ({ ...tx, meta: null })],
    ['failed', tx => ({ ...tx, meta: { ...tx.meta, err: { InstructionError: [0, { Custom: 1 }] } } })],
    ['wrong slot', tx => ({ ...tx, slot: tx.slot + 1 })],
  ]) {
    test(`regression: reject clean history if finalized ${kind} transaction is ${problem}`, async () => {
      const f = createFake();
      f.transactions.set(signature, change(f.transactions.get(signature)));
      await assert.rejects(draw(commitment, { connection: f.connection, signer: KEYPAIR }), /missing a successful/i);
      assert.equal(f.sendCount(), 1);
      assert.ok(f.named('getTransaction').some(r => r.signature === signature && r.config.commitment === 'finalized'));
    });
  }
}

test('regression: transaction read errors are sanitized and do not trigger another send', async () => {
  const f = createFake();
  f.errors.getTransaction = new Error(`RPC unavailable ${SENTINEL}`);
  await assert.rejects(draw(commitment, { connection: f.connection, signer: KEYPAIR }), {
    message: 'Transaction read failed',
  });
  assert.equal(f.sendCount(), 1);
});
