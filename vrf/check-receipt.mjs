// Read-only devnet receipt check. Does not sign, send, or persist anything.
import { readFile } from 'node:fs/promises';
import { verifyDevnet } from './devnet.mjs';

const TIMEOUT_MS = 35_000;
const FAILURE_MESSAGE = 'Cannot verify receipt; check devnet RPC availability and proof.';

// Flush the neutral message, then force exit so a pending RPC request cannot
// keep the process alive after a timeout or failure.
function fail() {
  process.exitCode = 1;
  process.stderr.write(`${FAILURE_MESSAGE}\n`, () => process.exit(1));
}

async function verifyReceipt(proof) {
  return await verifyDevnet(proof);
}

let timeoutId;
try {
  const receiptUrl = new URL('./receipt.json', import.meta.url);
  const proof = JSON.parse(await readFile(receiptUrl, 'utf8'));

  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('receipt verification timed out'));
    }, TIMEOUT_MS);
  });

  const verified = await Promise.race([verifyReceipt(proof), timeout]);

  if (verified !== true) {
    fail();
  } else {
    console.log('Devnet receipt verified.');
    console.log(`Request: ${proof.request}`);
    console.log(`Callback: ${proof.fulfill}`);
  }
} catch {
  fail();
} finally {
  clearTimeout(timeoutId);
}
