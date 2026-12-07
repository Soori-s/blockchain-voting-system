const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const { Web3 } = require('web3');
const compileContracts = require('./compile');

const RPC_URL = process.env.GANACHE_RPC_URL || 'http://127.0.0.1:7545';
const DEPLOYER_KEY = process.env.DEPLOYER_PRIVATE_KEY;

async function deploy() {
  console.log('[Deployer] Initializing Web3 with RPC:', RPC_URL);
  const web3 = new Web3(RPC_URL);

  if (!DEPLOYER_KEY) {
    throw new Error('DEPLOYER_PRIVATE_KEY is missing in environment variables');
  }

  const deployerAccount = web3.eth.accounts.privateKeyToAccount(DEPLOYER_KEY);
  web3.eth.accounts.wallet.add(deployerAccount);
  web3.eth.defaultAccount = deployerAccount.address;

  console.log(`[Deployer] Deploying from account: ${deployerAccount.address}`);
  const balance = await web3.eth.getBalance(deployerAccount.address);
  console.log(`[Deployer] Account balance: ${web3.utils.fromWei(balance, 'ether')} ETH`);

  // Ensure contracts are compiled
  const artifacts = compileContracts();

  const deployContract = async (name, args = []) => {
    console.log(`\n[Deployer] Deploying ${name}...`);
    const artifact = artifacts[name];
    if (!artifact) throw new Error(`Artifact for ${name} not found`);

    const contract = new web3.eth.Contract(artifact.abi);
    const deployTx = contract.deploy({
      data: '0x' + artifact.bytecode,
      arguments: args,
    });

    const gasEstimate = await deployTx.estimateGas({ from: deployerAccount.address });
    const deployed = await deployTx.send({
      from: deployerAccount.address,
      gas: Math.floor(Number(gasEstimate) * 1.2).toString(),
      gasPrice: await web3.eth.getGasPrice(),
    });

    console.log(`[Deployer] ✓ ${name} deployed at: ${deployed.options.address}`);
    return deployed;
  };

  // 1. Deploy Authentication
  const auth = await deployContract('Authentication');

  // 2. Deploy VoterRegistration
  const voterReg = await deployContract('VoterRegistration', [auth.options.address]);

  // 3. Deploy ElectionManagement
  const electionMgmt = await deployContract('ElectionManagement', [auth.options.address]);

  // 4. Deploy Voting
  const voting = await deployContract('Voting', [
    auth.options.address,
    voterReg.options.address,
    electionMgmt.options.address,
  ]);

  // 5. Deploy ResultAudit
  const audit = await deployContract('ResultAudit', [
    auth.options.address,
    electionMgmt.options.address,
    voting.options.address,
  ]);

  // Authorize Voting contract and deployer as officer in Authentication
  console.log('\n[Deployer] Configuring permissions in Authentication...');
  const addOfficerTx = auth.methods.addOfficer(voting.options.address);
  await addOfficerTx.send({
    from: deployerAccount.address,
    gas: '200000',
  });
  console.log(`[Deployer] ✓ Granted officer authorization to Voting contract`);

  const chainId = await web3.eth.getChainId();

  const deploymentRecord = {
    network: 'ganache',
    chainId: chainId.toString(),
    rpcUrl: RPC_URL,
    deployer: deployerAccount.address,
    deployedAt: new Date().toISOString(),
    contracts: {
      Authentication: {
        address: auth.options.address,
        abi: artifacts.Authentication.abi,
      },
      VoterRegistration: {
        address: voterReg.options.address,
        abi: artifacts.VoterRegistration.abi,
      },
      ElectionManagement: {
        address: electionMgmt.options.address,
        abi: artifacts.ElectionManagement.abi,
      },
      Voting: {
        address: voting.options.address,
        abi: artifacts.Voting.abi,
      },
      ResultAudit: {
        address: audit.options.address,
        abi: artifacts.ResultAudit.abi,
      },
    },
  };

  const outputPath = path.resolve(__dirname, '../deployed_contracts.json');
  fs.writeFileSync(outputPath, JSON.stringify(deploymentRecord, null, 2));
  console.log(`\n[Deployer] Deployment summary written to: ${outputPath}`);

  // Also write a copy to backend/src/config/contracts.json for seamless Web3 bridge usage in Phase 4
  const backendConfigDir = path.resolve(__dirname, '../../backend/src/config');
  if (!fs.existsSync(backendConfigDir)) {
    fs.mkdirSync(backendConfigDir, { recursive: true });
  }
  fs.writeFileSync(
    path.join(backendConfigDir, 'deployed_contracts.json'),
    JSON.stringify(deploymentRecord, null, 2)
  );
  console.log(`[Deployer] Synced contract configuration to backend/src/config/deployed_contracts.json`);

  return deploymentRecord;
}

if (require.main === module) {
  deploy().catch((err) => {
    console.error('[Deployer Fatal]', err);
    process.exit(1);
  });
}

module.exports = deploy;
