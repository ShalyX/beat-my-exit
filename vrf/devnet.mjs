// Read-only devnet receipt verifier and request builder. Does not sign or send.
import { createHash } from 'node:crypto';
import {
  Connection,
  PublicKey,
  SYSVAR_SLOT_HASHES_PUBKEY,
  SystemProgram,
  TransactionInstruction,
} from '@solana/web3.js';
import bs58 from 'bs58';

export const PROGRAM = new PublicKey('Eh1vUHaE2wDznwd84jVUuHmja1kwKKuMpVtLuPDdnFhM');
export const QUEUE = new PublicKey('Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh');
export const VRF = new PublicKey('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz');

const GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const ENDPOINT = 'https://api.devnet.solana.com';
const COMMITMENT = 'finalized';
const ASK = Buffer.from('BME/ask1');
const END = Buffer.from('BME/end1');
const IDENTITY = Buffer.from('identity');
const ROUND = Buffer.from('exit');
const SIZE = 160;
const HEX32 = /^[0-9a-f]{64}$/;

let defaultConnection;

function asPublicKey(value) {
  return value instanceof PublicKey ? value : new PublicKey(value);
}

function isHex32(value) {
  return typeof value === 'string' && HEX32.test(value);
}

function isSignature(value) {
  if (typeof value !== 'string') return false;
  try {
    return bs58.decode(value).length === 64;
  } catch {
    return false;
  }
}

function u32(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}

function u64(value) {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(value));
  return bytes;
}

function roundPda(payer, seed) {
  return PublicKey.findProgramAddressSync([ROUND, payer.toBuffer(), seed], PROGRAM)[0];
}

function identityPda() {
  return PublicKey.findProgramAddressSync([IDENTITY], PROGRAM)[0];
}

function scopedIdentityPda() {
  return PublicKey.findProgramAddressSync([IDENTITY, PROGRAM.toBuffer()], VRF)[0];
}

function oracleDataPda(oracle) {
  return PublicKey.findProgramAddressSync([Buffer.from('oracle'), oracle.toBuffer()], VRF)[0];
}

function connectionFor(injected) {
  if (injected?.connection) return injected.connection;
  if (injected) return injected;
  defaultConnection ??= new Connection(ENDPOINT, COMMITMENT);
  return defaultConnection;
}

function instructionData(value) {
  if (typeof value === 'string') return Buffer.from(bs58.decode(value));
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (Array.isArray(value)) return Buffer.from(value);
  return Buffer.alloc(0);
}

// Build a single account-key view for legacy and v0 messages, including the
// writable and readonly addresses loaded from address lookup tables.
function messageView(tx) {
  const message = tx?.transaction?.message;
  if (!message) return null;
  const staticKeys = message.staticAccountKeys ?? message.accountKeys;
  if (!Array.isArray(staticKeys) || staticKeys.length === 0) return null;
  const loaded = tx.meta?.loadedAddresses ?? {};
  const writable = Array.isArray(loaded.writable) ? loaded.writable.map(asPublicKey) : [];
  const readonly = Array.isArray(loaded.readonly) ? loaded.readonly.map(asPublicKey) : [];
  const keys = [...staticKeys.map(asPublicKey), ...writable, ...readonly];
  const header = message.header ?? {};
  const required = Number(header.numRequiredSignatures ?? 0);
  const readonlySigned = Number(header.numReadonlySignedAccounts ?? 0);
  const readonlyUnsigned = Number(header.numReadonlyUnsignedAccounts ?? 0);
  const writableUnsigned = staticKeys.length - required - readonlyUnsigned;
  return {
    message,
    keys,
    signer(index) {
      return index >= 0 && index < required;
    },
    writable(index) {
      if (index < 0 || index >= keys.length) return false;
      if (index < required) return index < required - readonlySigned;
      if (index < staticKeys.length) return index - required < writableUnsigned;
      return index - staticKeys.length < writable.length;
    },
  };
}

function resolve(view, instruction, index) {
  const programId = view.keys[instruction.programIdIndex];
  if (!programId) return null;
  const accounts = instruction.accountKeyIndexes ?? instruction.accounts ?? [];
  const keys = [];
  for (const accountIndex of accounts) {
    const pubkey = view.keys[accountIndex];
    if (!pubkey) return null;
    keys.push({
      pubkey,
      isSigner: view.signer(accountIndex),
      isWritable: view.writable(accountIndex),
    });
  }
  return { index, programId, keys, data: instructionData(instruction.data) };
}

function topLevel(view) {
  const instructions = view.message.compiledInstructions ?? view.message.instructions ?? [];
  return instructions.map((instruction, index) => resolve(view, instruction, index));
}

function innerFor(tx, view, index) {
  const entry = (tx.meta?.innerInstructions ?? []).find(
    (candidate) => Number(candidate.index) === index,
  );
  if (!entry) return [];
  return entry.instructions.map((instruction, innerIndex) =>
    resolve(view, instruction, innerIndex),
  );
}

function sameKeys(actual, expected, compareFlags) {
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  for (let index = 0; index < expected.length; index += 1) {
    if (!actual[index]?.pubkey?.equals(expected[index].pubkey)) return false;
    if (compareFlags) {
      if (actual[index].isSigner !== expected[index].isSigner) return false;
      if (actual[index].isWritable !== expected[index].isWritable) return false;
    }
  }
  return true;
}

function requestKeys(payer, round) {
  return [
    { pubkey: payer, isSigner: true, isWritable: true },
    { pubkey: round, isSigner: false, isWritable: true },
    { pubkey: identityPda(), isSigner: false, isWritable: false },
    { pubkey: QUEUE, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: SYSVAR_SLOT_HASHES_PUBKEY, isSigner: false, isWritable: false },
    { pubkey: VRF, isSigner: false, isWritable: false },
  ];
}

// create_request_randomness_ix_const with discriminator 10:
// caller_seed, callback_program_id, callback_discriminator, one writable
// callback account (the round), and the caller seed again as callback args.
function requestCpiData(seed, round) {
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

function exactRequest(instructions, payer, round, seed) {
  const matches = instructions.filter(
    (instruction) =>
      instruction &&
      instruction.programId.equals(PROGRAM) &&
      instruction.data.length === ASK.length + seed.length &&
      instruction.data.subarray(0, ASK.length).equals(ASK),
  );
  if (matches.length !== 1) return null;
  const instruction = matches[0];
  if (!instruction.data.equals(Buffer.concat([ASK, seed]))) return null;
  if (!sameKeys(instruction.keys, requestKeys(payer, round), true)) return null;
  return instruction;
}

function requestCpi(inner, payer, seed, round) {
  const matches = inner.filter((instruction) => instruction && instruction.programId.equals(VRF));
  if (matches.length !== 1) return null;
  const instruction = matches[0];
  if (!instruction.data.equals(requestCpiData(seed, round))) return null;
  const expected = [
    { pubkey: payer },
    { pubkey: identityPda() },
    { pubkey: QUEUE },
    { pubkey: SystemProgram.programId },
    { pubkey: SYSVAR_SLOT_HASHES_PUBKEY },
  ];
  if (!sameKeys(instruction.keys, expected, false)) return null;
  return instruction;
}

function exactFulfill(instructions, round) {
  const matches = instructions.filter(
    (instruction) =>
      instruction &&
      instruction.programId.equals(VRF) &&
      instruction.data.length === 168 &&
      instruction.data.readBigUInt64LE(0) === 4n,
  );
  if (matches.length !== 1) return null;
  const instruction = matches[0];
  if (instruction.keys.length !== 6) return null;
  const oracle = instruction.keys[0].pubkey;
  const expected = [
    { pubkey: oracle, isSigner: true, isWritable: true },
    { pubkey: scopedIdentityPda(), isSigner: false, isWritable: false },
    { pubkey: oracleDataPda(oracle), isSigner: false, isWritable: false },
    { pubkey: QUEUE, isSigner: false, isWritable: true },
    { pubkey: PROGRAM, isSigner: false, isWritable: false },
    { pubkey: round, isSigner: false, isWritable: true },
  ];
  if (!sameKeys(instruction.keys, expected, true)) return null;
  return instruction;
}

function fulfillCpi(inner, round, randomness, seed) {
  const matches = inner.filter(
    (instruction) => instruction && instruction.programId.equals(PROGRAM),
  );
  if (matches.length !== 1) return null;
  const instruction = matches[0];
  if (!instruction.data.equals(Buffer.concat([END, randomness, seed]))) return null;
  const expected = [{ pubkey: scopedIdentityPda() }, { pubkey: round }];
  if (!sameKeys(instruction.keys, expected, false)) return null;
  return instruction;
}

export function requestIx(payerPublicKey, commitmentHex) {
  if (!isHex32(commitmentHex)) {
    throw new TypeError('commitment must be 32 lowercase hex bytes');
  }
  const payer = asPublicKey(payerPublicKey);
  const seed = Buffer.from(commitmentHex, 'hex');
  const round = roundPda(payer, seed);
  return new TransactionInstruction({
    programId: PROGRAM,
    keys: requestKeys(payer, round),
    data: Buffer.concat([ASK, seed]),
  });
}

export async function verifyDevnet(proof, injectedConnection) {
  try {
    return await verifyAgainst(connectionFor(injectedConnection), proof);
  } catch {
    return false;
  }
}
async function verifyAgainst(connection, proof) {
  if (!proof || typeof proof !== 'object') return false;
  if (proof.network !== 'devnet') return false;
  if (proof.program !== PROGRAM.toBase58()) return false;
  if (typeof proof.payer !== 'string' || typeof proof.round !== 'string') return false;
  if (!isHex32(proof.commitment) || !isHex32(proof.randomness)) return false;
  if (!isSignature(proof.request) || !isSignature(proof.fulfill)) return false;
  if (proof.request === proof.fulfill) return false;

  const payer = asPublicKey(proof.payer);
  const round = asPublicKey(proof.round);
  const seed = Buffer.from(proof.commitment, 'hex');
  const expectedRound = roundPda(payer, seed);
  if (!round.equals(expectedRound)) return false;
  if (proof.round !== expectedRound.toBase58()) return false;
  const expectedRandomness = Buffer.from(proof.randomness, 'hex');

  if ((await connection.getGenesisHash()) !== GENESIS) return false;

  const account = await connection.getAccountInfo(round, COMMITMENT);
  if (!account) return false;
  if (!account.owner || !asPublicKey(account.owner).equals(PROGRAM)) return false;
  const data = Buffer.from(account.data ?? []);
  if (data.length !== SIZE) return false;
  if (!data.subarray(0, 8).equals(END)) return false;
  if (!data.subarray(8, 40).equals(payer.toBuffer())) return false;
  if (!data.subarray(40, 72).equals(seed)) return false;
  if (!data.subarray(72, 104).equals(QUEUE.toBuffer())) return false;
  const requestSlot = data.readBigUInt64LE(104);
  const settleSlot = data.readBigUInt64LE(120);
  if (settleSlot <= requestSlot) return false;
  if (!data.subarray(128, 160).equals(expectedRandomness)) return false;

  const requestTx = await connection.getTransaction(proof.request, {
    commitment: COMMITMENT,
    maxSupportedTransactionVersion: 0,
  });
  if (!requestTx || requestTx.meta?.err != null) return false;
  if (BigInt(requestTx.slot) !== requestSlot) return false;
  const requestView = messageView(requestTx);
  if (!requestView) return false;
  if (!requestView.keys[0]?.equals(payer) || !requestView.signer(0)) return false;
  const request = exactRequest(topLevel(requestView), payer, round, seed);
  if (!request) return false;
  if (!requestCpi(innerFor(requestTx, requestView, request.index), payer, seed, round)) {
    return false;
  }

  const fulfillTx = await connection.getTransaction(proof.fulfill, {
    commitment: COMMITMENT,
    maxSupportedTransactionVersion: 0,
  });
  if (!fulfillTx || fulfillTx.meta?.err != null) return false;
  if (BigInt(fulfillTx.slot) !== settleSlot) return false;
  const fulfillView = messageView(fulfillTx);
  if (!fulfillView) return false;
  if (!fulfillView.signer(0)) return false;
  const fulfill = exactFulfill(topLevel(fulfillView), round);
  if (!fulfill) return false;
  const proofBytes = fulfill.data.subarray(40, 168);
  const derived = createHash('sha256').update(proofBytes.subarray(0, 32)).digest();
  if (!derived.equals(expectedRandomness)) return false;
  if (
    !fulfillCpi(
      innerFor(fulfillTx, fulfillView, fulfill.index),
      round,
      expectedRandomness,
      seed,
    )
  ) {
    return false;
  }

  return true;
}
