import { createPublicClient, http, parseAbi, parseEventLogs, type Hash } from 'viem';
import { hardhat, sepolia } from 'viem/chains';

const address = (process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || '0x8464135c8F25Da09e49BC8782676a84730C318bC') as `0x${string}`;
const abi = parseAbi([
  'event CampaignCreated(uint256 indexed campaignId, address indexed recipient, uint256 targetAmount, uint256 deadline, string ipfsHash)',
  'event DonationReceived(uint256 indexed campaignId, address indexed donor, uint256 amount)',
  'function owner() view returns (address)',
]);

/** Reads a mined transaction and returns only events emitted by our contract. */
export async function readTx(hash: Hash) {
  const url = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL;
  const client = createPublicClient({
    chain: url ? sepolia : hardhat,
    transport: http(url || process.env.NEXT_PUBLIC_HARDHAT_RPC_URL || 'http://127.0.0.1:8545'),
  });
  const receipt = await client.getTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Transaction failed on chain.');
  const logs = receipt.logs.filter((l) => l.address.toLowerCase() === address.toLowerCase());
  const owner = await client.readContract({ address, abi, functionName: 'owner' });
  return { events: parseEventLogs({ abi, logs }), fromOwner: receipt.from.toLowerCase() === owner.toLowerCase() };
}
