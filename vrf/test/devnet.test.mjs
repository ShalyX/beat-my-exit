import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  Message,
  MessageV0,
  PublicKey,
  SYSVAR_SLOT_HASHES_PUBKEY,
  SystemProgram,
} from '@solana/web3.js';
import bs58 from 'bs58';
import { PROGRAM, QUEUE, VRF, requestIx, verifyDevnet } from '../devnet.mjs';

const GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const ASK = Buffer.from('BME/ask1');
const END = Buffer.from('BME/end1');
const SLOT_HASHES = SYSVAR_SLOT_HASHES_PUBKEY;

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

const payer = new PublicKey(Buffer.alloc(32, 1));
const oracle = new PublicKey(Buffer.alloc(32, 2));
const commitment = Buffer.alloc(32, 5).toString('hex');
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

const proofBytes = Buffer.from(Array.from({ length: 128 }, (_, index) => (index * 37 + 11) & 255));
const randomness = sha(proofBytes.subarray(0, 32));
const requestSlot = 533897293;
const settleSlot = 533897296;
const requestTime = 1797471582;
const requestSignature = bs58.encode(Buffer.alloc(64, 3));
const fulfillSignature = bs58.encode(Buffer.alloc(64, 4));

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

function requestCpiData({
  callerSeed = seed,
  callbackProgram = PROGRAM,
  callbackDiscriminator = END,
  callbackAccount = round,
  callbackSigner = false,
  callbackWritable = true,
  callbackArgs = seed,
} = {}) {
  return Buffer.concat([
    u64(10),
    callerSeed,
    callbackProgram.toBuffer(),
    u32(callbackDiscriminator.length),
    callbackDiscriminator,
    u32(1),
    callbackAccount.toBuffer(),
    Buffer.from([callbackSigner ? 1 : 0, callbackWritable ? 1 : 0]),
    u32(callbackArgs.length),
    callbackArgs,
  ]);
}

function fulfillData({ proof = proofBytes, input = Buffer.alloc(32, 0x42), discriminator = 4 } = {}) {
  return Buffer.concat([u64(discriminator), input, proof]);
}

function consumerCpiData({
  output = randomness,
  callerSeed = seed,
  discriminator = END,
} = {}) {
  return Buffer.concat([discriminator, output, callerSeed]);
}

function requestMessage({
  outerData = Buffer.concat([ASK, seed]),
  outerAccounts = [0, 4, 1, 5, 2, 3, 6],
  outerProgram = 7,
  innerData = requestCpiData(),
  innerAccounts = [0, 1, 5, 2, 3],
  innerProgram = 6,
  includeInner = true,
  staticKeys = [payer, identity, SystemProgram.programId, SLOT_HASHES],
  loadedWritable = [round, QUEUE],
  loadedReadonly = [VRF, PROGRAM],
  header = {
    numRequiredSignatures: 1,
    numReadonlySignedAccounts: 0,
    numReadonlyUnsignedAccounts: 3,
  },
} = {}) {
  const message = new MessageV0({
    header,
    staticAccountKeys: staticKeys,
    recentBlockhash: '11111111111111111111111111111111',
    compiledInstructions: [
      { programIdIndex: outerProgram, accountKeyIndexes: outerAccounts, data: outerData },
    ],
    addressTableLookups: [
      {
        accountKey: new PublicKey(Buffer.alloc(32, 9)),
        writableIndexes: [0, 1],
        readonlyIndexes: [0, 1],
      },
    ],
  });
  const innerInstructions = includeInner
    ? [
        {
          index: 0,
          instructions: [
            {
              programIdIndex: innerProgram,
              accounts: innerAccounts,
              data: bs58.encode(innerData),
            },
          ],
        },
      ]
    : [];
  return {
    message,
    innerInstructions,
    loadedAddresses: { writable: loadedWritable, readonly: loadedReadonly },
  };
}

function requestTransaction({ slot = requestSlot, err = null, built = requestMessage() } = {}) {
  return {
    slot,
    blockTime: requestTime,
    meta: {
      err,
      fee: 5000,
      preBalances: [],
      postBalances: [],
      innerInstructions: built.innerInstructions,
      loadedAddresses: built.loadedAddresses,
      logMessages: [],
    },
    transaction: { message: built.message, signatures: [requestSignature] },
    version: 0,
  };
}

function fulfillMessage({
  outerData = fulfillData(),
  outerAccounts = [0, 3, 4, 2, 5, 1],
  outerProgram = 6,
  innerData = consumerCpiData(),
  innerAccounts = [3, 1],
  innerProgram = 5,
  includeInner = true,
  keys = [oracle, round, QUEUE, scopedIdentity, oracleData, PROGRAM, VRF],
} = {}) {
  const message = new Message({
    header: {
      numRequiredSignatures: 1,
      numReadonlySignedAccounts: 0,
      numReadonlyUnsignedAccounts: 4,
    },
    accountKeys: keys,
    recentBlockhash: '11111111111111111111111111111111',
    instructions: [
      {
        programIdIndex: outerProgram,
        accounts: outerAccounts,
        data: bs58.encode(outerData),
      },
    ],
  });
  const innerInstructions = includeInner
    ? [
        {
          index: 0,
          instructions: [
            {
              programIdIndex: innerProgram,
              accounts: innerAccounts,
              data: bs58.encode(innerData),
            },
          ],
        },
      ]
    : [];
  return { message, innerInstructions };
}

function fulfillTransaction({ slot = settleSlot, err = null, built = fulfillMessage() } = {}) {
  return {
    slot,
    blockTime: requestTime + 3,
    meta: {
      err,
      fee: 5000,
      preBalances: [],
      postBalances: [],
      innerInstructions: built.innerInstructions,
      loadedAddresses: { writable: [], readonly: [] },
      logMessages: [],
    },
    transaction: { message: built.message, signatures: [fulfillSignature] },
    version: 'legacy',
  };
}

function fixture() {
  const f = {
    proof: {
      network: 'devnet',
      program: PROGRAM.toBase58(),
      payer: payer.toBase58(),
      round: round.toBase58(),
      commitment,
      randomness: randomness.toString('hex'),
      request: requestSignature,
      fulfill: fulfillSignature,
    },
    genesis: GENESIS,
    account: {
      data: settledData(),
      owner: PROGRAM,
      executable: false,
      lamports: 1_000_000,
      rentEpoch: 0,
    },
    requestTx: requestTransaction(),
    fulfillTx: fulfillTransaction(),
    calls: [],
  };
  f.connection = {
    getGenesisHash: async () => {
      f.calls.push(['genesis']);
      return f.genesis;
    },
    getAccountInfo: async (pubkey, commitmentArg) => {
      f.calls.push(['account', pubkey, commitmentArg]);
      return f.account;
    },
    getTransaction: async (signature, config) => {
      f.calls.push(['transaction', signature, config]);
      if (signature === f.proof.request) return f.requestTx;
      if (signature === f.proof.fulfill) return f.fulfillTx;
      return null;
    },
  };
  return f;
}

test('exports the pinned devnet program, queue and VRF', () => {
  assert.equal(PROGRAM.toBase58(), 'Eh1vUHaE2wDznwd84jVUuHmja1kwKKuMpVtLuPDdnFhM');
  assert.equal(QUEUE.toBase58(), 'Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh');
  assert.equal(VRF.toBase58(), 'Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz');
});

test('requestIx encodes BME/ask1, derives identity and exit, and orders every account', () => {
  const ix = requestIx(payer, commitment);
  assert.ok(ix.programId.equals(PROGRAM));
  assert.deepEqual(ix.data, Buffer.concat([ASK, seed]));
  assert.equal(ix.keys.length, 7);
  const expected = [
    [payer, true, true],
    [round, false, true],
    [identity, false, false],
    [QUEUE, false, true],
    [SystemProgram.programId, false, false],
    [SLOT_HASHES, false, false],
    [VRF, false, false],
  ];
  expected.forEach(([pubkey, isSigner, isWritable], index) => {
    assert.ok(ix.keys[index].pubkey.equals(pubkey), `account ${index}`);
    assert.equal(ix.keys[index].isSigner, isSigner, `signer ${index}`);
    assert.equal(ix.keys[index].isWritable, isWritable, `writable ${index}`);
  });
  assert.ok(requestIx(payer.toBase58(), commitment).keys[0].pubkey.equals(payer));
});

test('requestIx rejects a commitment that is not 32 lowercase hex bytes', () => {
  for (const bad of ['', '0', '0'.repeat(63), '0'.repeat(65), 'A'.repeat(64), null, 42]) {
    assert.throws(() => requestIx(payer, bad), /commitment/i);
  }
});

test('verifyDevnet accepts a finalized 160-byte round with versioned loaded addresses', async () => {
  const f = fixture();
  assert.equal(await verifyDevnet(f.proof, f.connection), true);
  assert.deepEqual(
    f.calls.map((call) => call[0]),
    ['genesis', 'account', 'transaction', 'transaction'],
  );
  assert.ok(f.calls[1][1].equals(round));
  assert.equal(f.calls[1][2], 'finalized');
  assert.equal(f.calls[2][2].commitment, 'finalized');
  assert.equal(f.calls[2][2].maxSupportedTransactionVersion, 0);
});

test('verifyDevnet accepts a raw RPC-shaped versioned message', async () => {
  const f = fixture();
  const built = requestMessage();
  const message = built.message;
  f.requestTx.transaction.message = {
    header: message.header,
    accountKeys: message.staticAccountKeys,
    recentBlockhash: message.recentBlockhash,
    instructions: message.compiledInstructions.map((ix) => ({
      programIdIndex: ix.programIdIndex,
      accounts: ix.accountKeyIndexes,
      data: bs58.encode(ix.data),
    })),
    addressTableLookups: message.addressTableLookups,
  };
  assert.equal(await verifyDevnet(f.proof, f.connection), true);
});

test('verifyDevnet rejects tampered proofs, accounts and transactions', async () => {
  const cases = [
    ['network', (f) => (f.proof.network = 'localnet')],
    ['program', (f) => (f.proof.program = VRF.toBase58())],
    ['payer', (f) => (f.proof.payer = oracle.toBase58())],
    ['round', (f) => (f.proof.round = oracle.toBase58())],
    ['commitment', (f) => (f.proof.commitment = Buffer.alloc(32, 9).toString('hex'))],
    ['randomness', (f) => (f.proof.randomness = Buffer.alloc(32, 9).toString('hex'))],
    ['request signature', (f) => (f.proof.request = 'not-base58')],
    ['fulfill signature', (f) => (f.proof.fulfill = '0')],
    ['same signature', (f) => (f.proof.fulfill = f.proof.request)],
    ['genesis', (f) => (f.genesis = '11111111111111111111111111111111')],
    ['missing account', (f) => (f.account = null)],
    ['account owner', (f) => (f.account.owner = VRF)],
    ['account length', (f) => (f.account.data = f.account.data.subarray(0, 159))],
    ['account prefix', (f) => (f.account.data = settledData({ prefix: ASK }))],
    ['account payer', (f) => (f.account.data = settledData({ payerKey: oracle }))],
    ['account seed', (f) => (f.account.data = settledData({ seedValue: Buffer.alloc(32, 9) }))],
    ['account queue', (f) => (f.account.data = settledData({ queue: VRF }))],
    ['account request slot', (f) => (f.account.data = settledData({ requestSlotValue: requestSlot + 1 }))],
    ['account settle slot', (f) => (f.account.data = settledData({ settleSlotValue: settleSlot + 1 }))],
    ['account slot order', (f) => (f.account.data = settledData({ settleSlotValue: requestSlot }))],
    ['account randomness', (f) => (f.account.data = settledData({ randomnessValue: Buffer.alloc(32, 9) }))],
    ['missing request', (f) => (f.requestTx = null)],
    ['failed request', (f) => (f.requestTx.meta.err = { InstructionError: [0, { Custom: 1 }] })],
    ['request slot', (f) => (f.requestTx.slot = requestSlot + 1)],
    ['request payer not signer', (f) => (f.requestTx.transaction.message.header.numRequiredSignatures = 0)],
    [
      'request data',
      (f) =>
        (f.requestTx.transaction.message.compiledInstructions[0].data = Buffer.concat([
          ASK,
          Buffer.alloc(32, 9),
        ])),
    ],
    [
      'request accounts',
      (f) =>
        (f.requestTx.transaction.message.compiledInstructions[0].accountKeyIndexes = [
          0, 5, 1, 4, 2, 3, 6,
        ]),
    ],
    ['request CPI missing', (f) => (f.requestTx.meta.innerInstructions = [])],
    [
      'request CPI data',
      (f) =>
        (f.requestTx.meta.innerInstructions[0].instructions[0].data = bs58.encode(
          requestCpiData({ callbackWritable: false }),
        )),
    ],
    [
      'request CPI accounts',
      (f) => (f.requestTx.meta.innerInstructions[0].instructions[0].accounts = [0, 1, 5, 2]),
    ],
    [
      'request CPI program',
      (f) => (f.requestTx.meta.innerInstructions[0].instructions[0].programIdIndex = 7),
    ],
    ['missing fulfill', (f) => (f.fulfillTx = null)],
    ['failed fulfill', (f) => (f.fulfillTx.meta.err = { InstructionError: [0, { Custom: 1 }] })],
    ['fulfill slot', (f) => (f.fulfillTx.slot = settleSlot + 1)],
    [
      'fulfill accounts',
      (f) => (f.fulfillTx.transaction.message.instructions[0].accounts = [0, 4, 3, 2, 5, 1]),
    ],
    [
      'fulfill discriminator',
      (f) =>
        (f.fulfillTx.transaction.message.instructions[0].data = bs58.encode(
          fulfillData({ discriminator: 5 }),
        )),
    ],
    [
      'fulfill proof',
      (f) =>
        (f.fulfillTx.transaction.message.instructions[0].data = bs58.encode(
          fulfillData({ proof: Buffer.alloc(128, 7) }),
        )),
    ],
    ['fulfill CPI missing', (f) => (f.fulfillTx.meta.innerInstructions = [])],
    [
      'fulfill CPI output',
      (f) =>
        (f.fulfillTx.meta.innerInstructions[0].instructions[0].data = bs58.encode(
          consumerCpiData({ output: Buffer.alloc(32, 7) }),
        )),
    ],
    [
      'fulfill CPI seed',
      (f) =>
        (f.fulfillTx.meta.innerInstructions[0].instructions[0].data = bs58.encode(
          consumerCpiData({ callerSeed: Buffer.alloc(32, 7) }),
        )),
    ],
    [
      'fulfill CPI accounts',
      (f) => (f.fulfillTx.meta.innerInstructions[0].instructions[0].accounts = [3]),
    ],
    [
      'fulfill CPI program',
      (f) => (f.fulfillTx.meta.innerInstructions[0].instructions[0].programIdIndex = 6),
    ],
  ];

  for (const [label, mutate] of cases) {
    const f = fixture();
    mutate(f);
    assert.equal(await verifyDevnet(f.proof, f.connection), false, label);
  }
});
