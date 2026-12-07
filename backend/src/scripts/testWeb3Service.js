const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const web3Service = require('../services/web3Service');

async function testWeb3Service() {
  console.log('[Test Web3Service] Starting verification...');

  // 1. Test toBytes32
  const sample = 'test-id';
  const b32 = web3Service.toBytes32(sample);
  if (!b32.startsWith('0x') || b32.length !== 66) {
    throw new Error('toBytes32 failed format check');
  }
  console.log('[Test Web3Service] ✓ toBytes32 formatter verified.');

  // 2. Test reading eligibility
  const randomHash = web3Service.toBytes32('unregistered_hash');
  const eligible = await web3Service.isVoterEligibleOnChain(randomHash);
  if (eligible !== false) {
    throw new Error('Unregistered voter should not be eligible');
  }
  console.log('[Test Web3Service] ✓ isVoterEligibleOnChain verified.');

  console.log('[Test Web3Service] Web3Service integration verified successfully!');
}

testWeb3Service().catch((err) => {
  console.error('[Test Web3Service FATAL]', err);
  process.exit(1);
});
