import { connectorsForWallets } from '@rainbow-me/rainbowkit';
import { metaMaskWallet, injectedWallet, rainbowWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets';
import { sepolia, hardhat } from 'wagmi/chains';
import { createConfig, http } from 'wagmi';

export const MEDITRUST_CONTRACT_ADDRESS =
  process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "0x8464135c8F25Da09e49BC8782676a84730C318bC";

export { INR_TO_ETH_RATE } from './rates';

export const MERCHANT_UPI_ID =
  process.env.NEXT_PUBLIC_MERCHANT_UPI_ID || "meditrust.escrow@icici";

export const getEtherscanTxUrl = (txHash: string) => {
  return `https://sepolia.etherscan.io/tx/${txHash}`;
};

export const getEtherscanAddressUrl = (address: string = MEDITRUST_CONTRACT_ADDRESS) => {
  return `https://sepolia.etherscan.io/address/${address}`;
};

const connectors = connectorsForWallets(
  [
    {
      groupName: 'Popular & Injected',
      wallets: [injectedWallet, metaMaskWallet, rainbowWallet, walletConnectWallet],
    },
  ],
  {
    appName: 'MediTrust',
    projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || 'a5cf6e838634cf4cfbdc7eeeb1ef748b',
  }
);

const hardhatRpcUrl = process.env.NEXT_PUBLIC_HARDHAT_RPC_URL || 'http://127.0.0.1:8545';
const sepoliaRpcUrl = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL;

export const config = createConfig({
  connectors,
  chains: [hardhat, sepolia],
  transports: {
    [hardhat.id]: http(hardhatRpcUrl),
    [sepolia.id]: sepoliaRpcUrl ? http(sepoliaRpcUrl) : http(),
  },
  ssr: true,
});
