'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useWriteContract, useAccount, useWaitForTransactionReceipt, useConnect, useChainId, useSwitchChain } from 'wagmi';
import { hardhat, sepolia } from 'wagmi/chains';
import { parseEther } from 'viem';
import MediTrustABI from '@/lib/abi/MediTrustABI.json';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { MEDITRUST_CONTRACT_ADDRESS, INR_TO_ETH_RATE, getEtherscanTxUrl } from '@/lib/web3Config';
import { Wallet, Lock, ArrowUpRight, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

interface DonateOnChainProps {
  campaignId: number;
  onSuccess: (txHash: string) => void;
  donationAmountInInr: number;
}

export default function DonateOnChain({ campaignId, onSuccess, donationAmountInInr }: DonateOnChainProps) {
  const { isConnected } = useAccount();
  const { connectors, connect } = useConnect();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();

  // Convert INR to approximate ETH using configured exchange rate
  const inrToEthRate = INR_TO_ETH_RATE;
  const [customEthAmount, setCustomEthAmount] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const calculatedEth = Math.max(0.0001, donationAmountInInr / inrToEthRate).toFixed(4);
  const ethAmount = customEthAmount !== null ? customEthAmount : calculatedEth;

  const isSupportedChain = chainId === hardhat.id || chainId === sepolia.id;

  const { writeContract, data: hash, isPending, error } = useWriteContract();

  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({
    hash,
  });

  const handledHashRef = useRef<string | null>(null);

  useEffect(() => {
    if (isSuccess && hash && handledHashRef.current !== hash) {
      handledHashRef.current = hash;
      onSuccess(hash);
    }
  }, [isSuccess, hash, onSuccess]);

  const handleDirectConnect = () => {
    const injectedConn = connectors.find(c => c.id === 'injected' || c.name.toLowerCase().includes('metamask')) || connectors[0];
    if (injectedConn) {
      connect({ connector: injectedConn });
    }
  };

  const handleDonate = async () => {
    setLocalError(null);
    if (!isConnected) {
      setLocalError("Please connect your Web3 wallet first.");
      return;
    }

    const parsedNumeric = Number(ethAmount);
    if (!ethAmount || !Number.isFinite(parsedNumeric) || parsedNumeric <= 0) {
      setLocalError("Please enter a valid ETH donation amount greater than zero.");
      return;
    }

    try {
      writeContract({
        address: MEDITRUST_CONTRACT_ADDRESS as `0x${string}`,
        abi: MediTrustABI.abi,
        functionName: 'donateToCampaign',
        args: [BigInt(campaignId)],
        value: parseEther(ethAmount),
        gas: BigInt(500000),
      });
    } catch (err: unknown) {
      console.error("Failed to execute on-chain transaction:", err);
      const msg = err instanceof Error ? err.message : "Transaction execution failed.";
      setLocalError(msg);
    }
  };

  return (
    <div className="space-y-4">
      {!isConnected ? (
        <div className="flex flex-col items-center justify-center p-6 bg-[#FAF9F6] border border-[#E5E7EB] rounded-2xl text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] flex items-center justify-center text-[#0F766E]">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="text-xs space-y-1">
            <span className="font-semibold text-[#111827] block text-sm">Web3 Wallet Connection Required</span>
            <span className="text-[#6B7280] block max-w-xs">
              Connect MetaMask or a supported wallet to authorize on-chain escrow contributions.
            </span>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleDirectConnect}
              className="px-4 py-2.5 bg-[#0F766E] hover:bg-[#0D625B] text-white rounded-xl text-xs font-semibold shadow-xs transition-colors flex items-center gap-2 cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Connect MetaMask</span>
            </button>
            <ConnectButton label="Other Wallets" />
          </div>
        </div>
      ) : (
        <div className="bg-[#FAF9F6] border border-[#E5E7EB] rounded-2xl p-4.5 space-y-4">
          <div className="flex justify-between items-center text-xs">
            <span className="text-[#6B7280] font-medium">Conversion estimate</span>
            <span className="font-mono font-semibold text-[#111827] tabular-nums">
              1 ETH ≈ ₹{inrToEthRate.toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="text-[11px] font-medium text-[#6B7280] block mb-1">Donation (INR)</label>
              <div className="px-3 py-2 bg-[#F3F1EC] border border-[#E5E7EB] rounded-xl text-xs font-semibold text-[#111827] tabular-nums">
                ₹{donationAmountInInr.toLocaleString()}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-medium text-[#6B7280] block mb-1">Amount (ETH)</label>
              <input
                type="number"
                step="0.0001"
                value={ethAmount}
                onChange={(e) => setCustomEthAmount(e.target.value)}
                className="w-full px-3 py-2 bg-white rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] font-mono font-semibold text-[#111827] tabular-nums"
              />
            </div>
          </div>

          {hash && (
            <div className="bg-white border border-[#E5E7EB] p-3.5 rounded-xl text-[11px] font-mono leading-relaxed space-y-1.5">
              <div className="text-[#0F766E] font-semibold flex justify-between items-center">
                <span>Transaction Dispatched</span>
                <a
                  href={getEtherscanTxUrl(hash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0F766E] hover:underline inline-flex items-center gap-1"
                >
                  <span>Sepolia Etherscan</span>
                  <ArrowUpRight className="w-3 h-3" />
                </a>
              </div>
              <div className="truncate text-[#6B7280]">Hash: {hash}</div>
              <div className="flex items-center gap-1.5 text-[#111827] font-sans font-medium">
                {isConfirming ? (
                  <>
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    <span>Confirming block validation...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
                    <span>Validated on-chain</span>
                  </>
                )}
              </div>
            </div>
          )}

          {(localError || error) && (
            <div className="bg-rose-50 border border-rose-200 p-3 rounded-xl text-[11px] text-rose-800 leading-snug space-y-1">
              <span className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                <span>Transaction Error</span>
              </span>
              <p>
                {localError
                  ? localError
                  : error?.message.includes("User rejected")
                  ? "Transaction was canceled in your wallet."
                  : error?.message.includes("Nonce") || error?.message.includes("nonce") || error?.message.includes("Internal JSON-RPC error")
                  ? "Wallet nonce mismatch. Fix: MetaMask → Settings → Advanced → Clear activity tab data."
                  : (error?.message || "").slice(0, 150) + "..."}
              </p>
            </div>
          )}

          {!isSupportedChain && (
            <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-center space-y-2">
              <span className="text-xs font-semibold text-amber-800 flex items-center justify-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Unsupported Network</span>
              </span>
              <p className="text-[11px] text-amber-700">
                Switch to Hardhat Localhost or Sepolia to submit an on-chain contribution.
              </p>
              <div className="flex justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => switchChain?.({ chainId: hardhat.id })}
                  className="px-3 py-1.5 bg-[#0F766E] hover:bg-[#0D625B] text-white rounded-lg text-[11px] font-semibold cursor-pointer"
                >
                  Hardhat (31337)
                </button>
                <button
                  type="button"
                  onClick={() => switchChain?.({ chainId: sepolia.id })}
                  className="px-3 py-1.5 bg-white border border-[#E5E7EB] hover:bg-[#F3F1EC] text-[#111827] rounded-lg text-[11px] font-semibold cursor-pointer"
                >
                  Sepolia Testnet
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleDonate}
            disabled={isPending || isConfirming || !isSupportedChain}
            className="w-full bg-[#0F766E] hover:bg-[#0D625B] text-white py-3 rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>
              {isPending ? 'Confirming in Wallet...' : isConfirming ? 'Confirming on Blockchain...' : 'Sign & Send On-Chain'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
