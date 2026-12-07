const fs = require('fs');
const path = require('path');
const solc = require('solc');

const contractsDir = path.resolve(__dirname, '../contracts');
const buildDir = path.resolve(__dirname, '../build');

function compileContracts() {
  console.log('[Compiler] Reading Solidity contracts from:', contractsDir);

  const contractFiles = fs
    .readdirSync(contractsDir)
    .filter((file) => file.endsWith('.sol'));

  if (contractFiles.length === 0) {
    throw new Error('No .sol contract files found in ' + contractsDir);
  }

  const sources = {};
  contractFiles.forEach((file) => {
    const filePath = path.join(contractsDir, file);
    sources[file] = {
      content: fs.readFileSync(filePath, 'utf8'),
    };
  });

  const input = {
    language: 'Solidity',
    sources,
    settings: {
      evmVersion: 'paris',
      optimizer: {
        enabled: true,
        runs: 200,
      },
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode.object'],
        },
      },
    },
  };

  console.log('[Compiler] Compiling with solc version:', solc.version());
  const output = JSON.parse(solc.compile(JSON.stringify(input)));

  let hasErrors = false;
  if (output.errors) {
    output.errors.forEach((err) => {
      if (err.severity === 'error') {
        hasErrors = true;
        console.error('[Compiler Error]', err.formattedMessage);
      } else {
        console.warn('[Compiler Warning]', err.formattedMessage);
      }
    });
  }

  if (hasErrors) {
    throw new Error('Solidity compilation failed with errors.');
  }

  if (!fs.existsSync(buildDir)) {
    fs.mkdirSync(buildDir, { recursive: true });
  }

  const compiledArtifacts = {};

  for (const contractFile in output.contracts) {
    for (const contractName in output.contracts[contractFile]) {
      const contract = output.contracts[contractFile][contractName];
      const artifact = {
        contractName,
        sourceName: contractFile,
        abi: contract.abi,
        bytecode: contract.evm.bytecode.object,
      };

      const artifactPath = path.join(buildDir, `${contractName}.json`);
      fs.writeFileSync(artifactPath, JSON.stringify(artifact, null, 2));
      compiledArtifacts[contractName] = artifact;
      console.log(`[Compiler] Artifact generated: ${contractName} -> build/${contractName}.json`);
    }
  }

  console.log('[Compiler] All contracts compiled successfully!');
  return compiledArtifacts;
}

if (require.main === module) {
  try {
    compileContracts();
  } catch (err) {
    console.error('[Compiler Fatal]', err.message);
    process.exit(1);
  }
}

module.exports = compileContracts;
