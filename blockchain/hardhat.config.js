require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

// Standard development fallback account used if custom PRIVATE_KEY is not set in .env
const DEFAULT_DEV_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

const userPrivateKey = process.env.PRIVATE_KEY;
let activePrivateKey = DEFAULT_DEV_KEY;

if (userPrivateKey && !userPrivateKey.includes("YOUR_METAMASK_PRIVATE_KEY") && userPrivateKey.trim().length > 10) {
  activePrivateKey = userPrivateKey.startsWith("0x") ? userPrivateKey.trim() : "0x" + userPrivateKey.trim();
}

const sepoliaUrl = (process.env.ALCHEMY_SEPOLIA_URL && !process.env.ALCHEMY_SEPOLIA_URL.includes("YOUR_ALCHEMY_API_KEY"))
  ? process.env.ALCHEMY_SEPOLIA_URL
  : "https://ethereum-sepolia-rpc.publicnode.com";

module.exports = {
  solidity: "0.8.20",
  networks: {
    hardhat: {
      chainId: 31337
    },
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337
    },
    sepolia: {
      url: sepoliaUrl,
      accounts: [activePrivateKey]
    }
  }
};
