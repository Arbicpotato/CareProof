'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useWriteContract, usePublicClient, useAccount, useWaitForTransactionReceipt, useConnect, useChainId, useSwitchChain } from 'wagmi';
import { hardhat, sepolia } from 'wagmi/chains';
import { isAddress, parseEther } from 'viem';
import { authFetch } from '@/lib/authFetch';
import type { Campaign } from '@/lib/db';
import MediTrustABI from '@/lib/abi/MediTrustABI.json';
import { MEDITRUST_CONTRACT_ADDRESS, getEtherscanTxUrl, getEtherscanAddressUrl, INR_TO_ETH_RATE } from '@/lib/web3Config';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { ShieldCheck, Lock, ArrowUpRight, Wallet, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';

interface MilestoneReleaseProps {
  campaign: Campaign;
  onRegistered: (chainCampaignId: number) => void;
  patientName: string;
  isHospitalVerified: boolean;
  onTrancheReleased?: (step: number, txHash: string) => void;
  onVerifiedOnChain?: (txHash: string) => void;
}

const defaultMilestones = [
  { step: 0, title: "Admission Deposit", percent: 30, desc: "Initial Hospital Admission & ICU Lock (30%)" },
  { step: 1, title: "Surgical Execution", percent: 40, desc: "Surgical Procedure & Therapy Execution (40%)" },
  { step: 2, title: "Post-Op Settlement", percent: 30, desc: "Post-Op Recovery & Discharge Settlement (30%)" },
];

export default function MilestoneReleaseOnChain({
  campaign,
  onRegistered,
  patientName,
  isHospitalVerified,
  onTrancheReleased,
  onVerifiedOnChain
}: MilestoneReleaseProps) {
  const campaignId = campaign.chainCampaignId;
  const [recipient, setRecipient] = useState('');
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const handleRegister = async () => {
    setLocalError(null);
    if (!isAddress(recipient) || !publicClient) {
      setLocalError("Enter the hospital's wallet address.");
      return;
    }
    try {
      const txHash = await writeContractAsync({
        address: MEDITRUST_CONTRACT_ADDRESS as `0x${string}`,
        abi: MediTrustABI.abi,
        functionName: 'createCampaign',
        args: [
          recipient,
          parseEther((campaign.targetAmount / INR_TO_ETH_RATE).toFixed(18)),
          BigInt(Math.max(1, campaign.daysLeft)),
          campaign.ipfsCid || '',
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      const res = await authFetch('/api/chain-campaign', { txHash, campaignId: campaign.id });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onRegistered(data.chainCampaignId);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  const { isConnected } = useAccount();
  const { connectors, connect } = useConnect();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const isSupportedChain = chainId === hardhat.id || chainId === sepolia.id;
  const [activeActionStep, setActiveActionStep] = useState<number | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const handledHashRef = useRef<string | null>(null);

  const handleDirectConnect = () => {
    const injectedConn = connectors.find(c => c.id === 'injected' || c.name.toLowerCase().includes('metamask')) || connectors[0];
    if (injectedConn) {
      connect({ connector: injectedConn });
    }
  };

  const { writeContract, data: hash, isPending, error } = useWriteContract();

  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({
    hash,
  });

  useEffect(() => {
    if (isSuccess && hash && handledHashRef.current !== hash) {
      handledHashRef.current = hash;
      if (isVerifying) {
        if (onVerifiedOnChain) onVerifiedOnChain(hash);
        const timer = setTimeout(() => setIsVerifying(false), 0);
        return () => clearTimeout(timer);
      } else if (activeActionStep !== null) {
        if (onTrancheReleased) onTrancheReleased(activeActionStep, hash);
        const timer = setTimeout(() => setActiveActionStep(null), 0);
        return () => clearTimeout(timer);
      }
    }
  }, [isSuccess, hash, isVerifying, activeActionStep, onVerifiedOnChain, onTrancheReleased]);

  const handleVerifyOnChain = async () => {
    setLocalError(null);
    if (!isConnected) {
      setLocalError("Please connect your Web3 wallet first.");
      return;
    }
    setIsVerifying(true);
    try {
      writeContract({
        address: MEDITRUST_CONTRACT_ADDRESS as `0x${string}`,
        abi: MediTrustABI.abi,
        functionName: 'verifyCampaign',
        args: [BigInt(campaignId!)],
        gas: BigInt(500000),
      });
    } catch (err: unknown) {
      console.error("Verification transaction failed:", err);
      setIsVerifying(false);
      const msg = err instanceof Error ? err.message : "On-chain verification execution failed.";
      setLocalError(msg);
    }
  };

  const handleReleaseTranche = async (step: number) => {
    setLocalError(null);
    if (!isConnected) {
      setLocalError("Please connect your Web3 wallet first.");
      return;
    }
    if (!isHospitalVerified) {
      setLocalError("Campaign must be hospital-verified before releasing milestone escrow tranches.");
      return;
    }

    setActiveActionStep(step);
    setIsVerifying(false);
    try {
      writeContract({
        address: MEDITRUST_CONTRACT_ADDRESS as `0x${string}`,
        abi: MediTrustABI.abi,
        functionName: 'releaseMilestoneTranche',
        args: [BigInt(campaignId!), step],
        gas: BigInt(500000),
      });
    } catch (err: unknown) {
      console.error("Tranche release transaction failed:", err);
      setActiveActionStep(null);
      const msg = err instanceof Error ? err.message : "On-chain milestone release failed.";
      setLocalError(msg);
    }
  };

  return (
    <div className="bg-[#FAF9F6] border border-[#E5E7EB] rounded-2xl p-5 text-[#111827] space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[#0F766E] font-semibold text-xs">
              <Lock className="w-3.5 h-3.5" />
              <span>Smart Contract Escrow</span>
            </span>
            <span className="bg-white text-[#6B7280] text-[10px] font-mono px-2 py-0.5 rounded-md border border-[#E5E7EB]">
              {chainId === hardhat.id ? 'Hardhat Local (31337)' : chainId === sepolia.id ? 'Sepolia Testnet' : 'Unsupported Network'}
            </span>
          </div>
          <h4 className="text-sm font-bold text-[#111827] mt-1">
            3-Tranche Milestone Payouts — {patientName}
          </h4>
        </div>

        <a
          href={getEtherscanAddressUrl(MEDITRUST_CONTRACT_ADDRESS)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-[#0F766E] hover:underline font-medium inline-flex items-center gap-1 shrink-0"
        >
          <span>View Contract</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </a>
      </div>

      {!isConnected ? (
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 text-center space-y-3">
          <p className="text-xs text-[#6B7280]">
            Connect the hospital auditor or contract owner wallet to manage on-chain escrow releases.
          </p>
          <div className="flex flex-col sm:flex-row justify-center items-center gap-2.5">
            <button
              type="button"
              onClick={handleDirectConnect}
              className="px-4 py-2 bg-[#0F766E] hover:bg-[#0D625B] text-white rounded-xl text-xs font-semibold shadow-xs transition-colors flex items-center gap-2 cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Connect MetaMask</span>
            </button>
            <ConnectButton label="Other Wallets" />
          </div>
        </div>
      ) : !campaignId ? (
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-3">
          <label className="text-xs text-[#6B7280] block">
            Hospital wallet that receives the funds (connect the contract owner wallet)
            <input
              value={recipient}
              onChange={(e) => setRecipient(e.target.value.trim())}
              placeholder="0x..."
              className="mt-1 w-full border border-[#E5E7EB] rounded-lg px-3 py-2 font-mono text-xs"
            />
          </label>
          <button type="button" onClick={handleRegister} className="px-4 py-2 bg-[#0F766E] text-white rounded-lg text-xs font-semibold cursor-pointer">
            Register campaign on-chain
          </button>
          {localError && <p className="text-[11px] text-rose-800">{localError}</p>}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Hospital Verification Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-[#E5E7EB]">
            <div className="space-y-0.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280] block">
                Hospital Audit Status
              </span>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${isHospitalVerified ? 'bg-[#059669]' : 'bg-amber-500'}`} />
                <span className={`text-xs font-semibold ${isHospitalVerified ? 'text-[#059669]' : 'text-amber-700'}`}>
                  {isHospitalVerified ? 'Verified by Hospital Authority' : 'Pending On-Chain Verification'}
                </span>
              </div>
            </div>

            {!isHospitalVerified && (
              <button
                type="button"
                onClick={handleVerifyOnChain}
                disabled={isPending || isConfirming || !isSupportedChain}
                className="bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold px-3.5 py-2 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {isPending && isVerifying ? 'Signing...' : isConfirming && isVerifying ? 'Confirming...' : 'Authorize & Verify On-Chain'}
                </span>
              </button>
            )}
          </div>

          {!isSupportedChain && (
            <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-center space-y-2">
              <span className="text-xs font-semibold text-amber-800 flex items-center justify-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Unsupported Network</span>
              </span>
              <p className="text-[11px] text-amber-700">
                Switch to Hardhat Localhost or Sepolia to manage on-chain escrow releases.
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

          {/* 3 Milestone Tranches */}
          <div className="space-y-2.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280] block">
              Milestone Escrow Tranches
            </span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {defaultMilestones.map((m) => (
                <div key={m.step} className="bg-white border border-[#E5E7EB] rounded-xl p-3.5 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex justify-between items-center text-[10px] font-mono text-[#6B7280] mb-1">
                      <span>TRANCHE {m.step + 1}</span>
                      <span className="text-[#0F766E] font-semibold">{m.percent}%</span>
                    </div>
                    <h5 className="text-xs font-bold text-[#111827] leading-snug">{m.title}</h5>
                    <p className="text-[11px] text-[#6B7280] mt-1 leading-relaxed">{m.desc}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleReleaseTranche(m.step)}
                    disabled={!isHospitalVerified || isPending || isConfirming || !isSupportedChain}
                    className="w-full bg-[#0F766E] hover:bg-[#0D625B] text-white text-xs font-semibold py-2 rounded-lg transition-colors shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isPending && activeActionStep === m.step
                      ? 'Signing...'
                      : isConfirming && activeActionStep === m.step
                      ? 'Confirming...'
                      : `Release Tranche ${m.step + 1}`}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {hash && (
            <div className="bg-white border border-[#E5E7EB] p-3.5 rounded-xl text-[11px] font-mono leading-relaxed space-y-1.5">
              <div className="text-[#0F766E] font-semibold">On-Chain Action Dispatched</div>
              <div className="truncate text-[#6B7280]">Transaction Hash: {hash}</div>
              <div className="flex justify-between items-center pt-1 font-sans">
                <span className="text-[#111827] font-medium flex items-center gap-1.5">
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
                </span>
                <a
                  href={getEtherscanTxUrl(hash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0F766E] hover:underline font-medium inline-flex items-center gap-1"
                >
                  <span>Etherscan</span>
                  <ArrowUpRight className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {(localError || error) && (
            <div className="text-[11px] text-rose-800 leading-snug bg-rose-50 p-3 rounded-xl border border-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <strong>Error:</strong>{' '}
                {localError
                  ? localError
                  : error?.message.includes("User rejected")
                  ? "Transaction rejected in wallet."
                  : error?.message}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
