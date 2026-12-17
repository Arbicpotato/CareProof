const fs = require("fs");
const path = require("path");

function getDeployedContractAddress() {
  if (process.env.CONTRACT_ADDRESS && process.env.CONTRACT_ADDRESS.trim()) {
    return process.env.CONTRACT_ADDRESS.trim();
  }

  const web3ConfigPath = path.join(__dirname, "../../src/lib/web3Config.ts");
  if (fs.existsSync(web3ConfigPath)) {
    const content = fs.readFileSync(web3ConfigPath, "utf8");
    const match = content.match(/0x[a-fA-F0-9]{40}/);
    if (match) {
      return match[0];
    }
  }

  throw new Error(
    "Contract address not found. Set CONTRACT_ADDRESS env var or run `npm run chain:deploy` first."
  );
}

module.exports = { getDeployedContractAddress };
