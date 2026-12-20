'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { authFetch } from '@/lib/authFetch';
import DonateOnChain from '@/components/DonateOnChain';
import { getEtherscanTxUrl } from '@/lib/web3Config';
import type { PublicCampaign } from '@/lib/demoCampaigns';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Info,
  Link2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';

interface GuestDonateModalProps {
  campaign: PublicCampaign;
  isOpen: boolean;
  onClose: () => void;
}

const PRESET_AMOUNTS = [1000, 2500, 5000, 10000];

export default function GuestDonateModal({
  campaign,
  isOpen,
  onClose,
}: GuestDonateModalProps) {
  const [user, setUser] = useState<User | null>(null);
  const [donorName, setDonorName] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [amountInr, setAmountInr] = useState<number>(2500);
  const [channel, setChannel] = useState<'blockchain' | 'razorpay'>(
    campaign.chainCampaignId ? 'blockchain' : 'razorpay'
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [completedTxHash, setCompletedTxHash] = useState('');
  const [completedReceiptId, setCompletedReceiptId] = useState('');
  const [guestNote, setGuestNote] = useState('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u?.displayName && !donorName) setDonorName(u.displayName);
      if (u?.email && !donorEmail) setDonorEmail(u.email);
    });
    return () => unsub();
  }, [donorName, donorEmail]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const effectiveName = donorName.trim() || 'Anonymous';
  const campaignPath = `/campaign/${encodeURIComponent(campaign.id || '')}`;

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window === 'undefined') return resolve(false);
      if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleRazorpayGuestFlow = async () => {
    setErrorMsg('');
    setGuestNote('');

    if (!amountInr || amountInr <= 0) {
      setErrorMsg('Please enter an amount greater than ₹0.');
      return;
    }

    if (campaign.isDemo) {
      setErrorMsg('This is a demo showcase campaign. Open a live verified campaign to make a contribution.');
      return;
    }

    setIsProcessing(true);
    try {
      const orderRes = user
        ? await authFetch('/api/razorpay/order', {
            amountInr,
            campaignId: campaign.id,
            donorName: effectiveName,
          })
        : await fetch('/api/razorpay/order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              amountInr,
              campaignId: campaign.id,
              donorName: effectiveName,
              guest: true,
            }),
          });

      const orderData = await orderRes.json().catch(() => ({}));
      if (orderRes.status === 401) {
        setErrorMsg(
          'Razorpay guest checkout is waiting on Member 3 API support (/api/razorpay/order currently requires sign-in). You can donate via Web3 Wallet without logging in, or sign in below.'
        );
        setIsProcessing(false);
        return;
      }

      if (!orderRes.ok) {
        setErrorMsg(orderData.error || 'Unable to initialize Razorpay order.');
        setIsProcessing(false);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) {
        setErrorMsg('Could not load Razorpay Checkout SDK.');
        setIsProcessing(false);
        return;
      }

      const RazorpayCtor = (
        window as unknown as {
          Razorpay: new (opts: Record<string, unknown>) => { open: () => void };
        }
      ).Razorpay;

      const rzp = new RazorpayCtor({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'MediTrust',
        description: `Direct support for ${campaign.title}`,
        order_id: orderData.orderId,
        prefill: {
          name: effectiveName,
          email: donorEmail.trim() || undefined,
        },
        theme: { color: '#0F766E' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = user
            ? await authFetch('/api/razorpay/verify', response)
            : await fetch('/api/razorpay/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(response),
              });
          const verifyData = await verifyRes.json().catch(() => ({}));
          if (verifyRes.ok && verifyData.verified) {
            setCompletedReceiptId(verifyData.receipt?.receiptId || '');
            setCompletedTxHash(response.razorpay_payment_id);
          } else {
            setErrorMsg(verifyData.error || 'Payment verification failed.');
          }
          setIsProcessing(false);
        },
        modal: {
          ondismiss: () => setIsProcessing(false),
        },
      });
      rzp.open();
    } catch (err) {
      console.error('Guest Razorpay flow error:', err);
      setErrorMsg('Could not start Razorpay checkout. Please try again.');
      setIsProcessing(false);
    }
  };

  const handleOnChainDonationSuccess = async (txHash: string) => {
    setErrorMsg('');
    setCompletedTxHash(txHash);
    setGuestNote('');

    try {
      const res = user
        ? await authFetch('/api/donations/chain', {
            txHash,
            campaignId: campaign.id,
            donorName: effectiveName,
            donorEmail: donorEmail.trim(),
          })
        : await fetch('/api/donations/chain', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              txHash,
              campaignId: campaign.id,
              donorName: effectiveName,
              donorEmail: donorEmail.trim(),
              guest: true,
            }),
          });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.receipt?.receiptId) {
        setCompletedReceiptId(data.receipt.receiptId);
      } else if (res.status === 401) {
        setGuestNote(
          'Your on-chain escrow transaction succeeded! Note: Firestore donor-list sync (/api/donations/chain) currently requires sign-in until Member 3 enables guest receipt recording.'
        );
      }
    } catch {
      setGuestNote(
        'Your on-chain escrow transaction succeeded. Could not sync a sample 80G receipt automatically.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111827]/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-donate-title"
    >
      <div className="w-full sm:max-w-lg bg-[#FAF9F6] rounded-t-2xl sm:rounded-2xl border border-[#E5E7EB] shadow-xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[10px] font-mono uppercase tracking-wider text-[#0F766E] font-semibold">
              No Login Required
            </span>
            <h2 id="guest-donate-title" className="text-lg font-bold tracking-tight text-[#111827] truncate mt-1.5">
              Support {campaign.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close donation dialog"
            className="w-11 h-11 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F1EC] shrink-0 cursor-pointer shadow-2xs"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {completedTxHash ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-4 flex items-start gap-3 shadow-2xs">
              <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-[#065F46]">
                <p className="font-bold text-sm">Thank you, {effectiveName}!</p>
                <p className="tabular-nums">
                  Your contribution of ₹{amountInr.toLocaleString()} has been recorded.
                </p>
                <p className="font-mono break-all text-[11px] pt-1">Ref: {completedTxHash}</p>
              </div>
            </div>

            {guestNote && (
              <div className="rounded-xl bg-white border border-[#E5E7EB] p-3.5 text-xs text-[#4B5563] flex items-start gap-2">
                <Info className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                <span className="leading-relaxed">{guestNote}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              {completedReceiptId && (
                <Link
                  href={`/verify/${encodeURIComponent(completedReceiptId)}`}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <span>View Sample 80G Receipt</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              )}
              {completedTxHash.startsWith('0x') && (
                <a
                  href={getEtherscanTxUrl(completedTxHash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-[#E5E7EB] hover:bg-[#F3F1EC] text-[#111827] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-2xs"
                >
                  <span>View On-Chain Tx</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F3F1EC] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Donor details */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-2xs space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="guest-donor-name" className="block text-xs font-medium text-[#374151] mb-1">
                    Display Name (optional)
                  </label>
                  <input
                    id="guest-donor-name"
                    type="text"
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    placeholder="Anonymous"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label htmlFor="guest-donor-email" className="block text-xs font-medium text-[#374151] mb-1">
                    Email for Sample 80G (optional)
                  </label>
                  <input
                    id="guest-donor-email"
                    type="email"
                    value={donorEmail}
                    onChange={(e) => setDonorEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
                  />
                </div>
              </div>

              {/* Amount selector */}
              <div className="space-y-2">
                <label htmlFor="guest-donation-amount" className="block text-xs font-medium text-[#374151]">
                  Contribution Amount (INR)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {PRESET_AMOUNTS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountInr(amt)}
                      className={`min-h-[42px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                        amountInr === amt
                          ? 'bg-[#0F766E] border-[#0F766E] text-white shadow-2xs'
                          : 'bg-[#FAF9F6] border-[#E5E7EB] text-[#111827] hover:bg-[#F3F1EC]'
                      }`}
                    >
                      ₹{amt.toLocaleString()}
                    </button>
                  ))}
                </div>
                <input
                  id="guest-donation-amount"
                  type="number"
                  min={100}
                  value={amountInr || ''}
                  onChange={(e) => setAmountInr(Math.max(0, Number(e.target.value)))}
                  className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5 text-sm font-bold tabular-nums text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
                />
              </div>
            </div>

            {/* Payment method switch */}
            <div className="space-y-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280] font-semibold block">
                Payment Channel
              </span>
              <div className="grid grid-cols-2 gap-1.5 bg-[#F3F1EC] border border-[#E5E7EB] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setChannel('blockchain');
                    setErrorMsg('');
                  }}
                  className={`min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    channel === 'blockchain'
                      ? 'bg-white text-[#0F766E] shadow-2xs border border-[#E5E7EB]'
                      : 'text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Web3 Escrow (30/40/30)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChannel('razorpay');
                    setErrorMsg('');
                  }}
                  className={`min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    channel === 'razorpay'
                      ? 'bg-white text-[#0F766E] shadow-2xs border border-[#E5E7EB]'
                      : 'text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Razorpay (INR)</span>
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
                {!user && (
                  <Link
                    href={`/login?redirect=${encodeURIComponent(campaignPath)}`}
                    className="inline-flex items-center gap-1 font-semibold text-[#0F766E] underline pl-6"
                  >
                    Sign in to continue &rarr;
                  </Link>
                )}
              </div>
            )}

            {channel === 'blockchain' ? (
              campaign.isDemo ? (
                <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4 text-xs text-[#4B5563] space-y-1.5 shadow-2xs">
                  <p className="font-semibold text-[#111827]">Demo Showcase Campaign</p>
                  <p className="leading-relaxed">
                    Wallet donations execute on Hardhat/Sepolia for live Firestore campaigns registered on-chain.
                  </p>
                </div>
              ) : campaign.chainCampaignId ? (
                <div className="space-y-3">
                  <p className="text-[11px] text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-3.5 py-2.5 leading-relaxed">
                    <strong>Escrow Protected:</strong> Wallet donations lock in the MediTrust smart contract and release in three verified stages (30%, 40%, 30%).
                  </p>
                  <DonateOnChain
                    campaignId={campaign.chainCampaignId}
                    onSuccess={handleOnChainDonationSuccess}
                    donationAmountInInr={amountInr}
                  />
                </div>
              ) : (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-1">
                  <p className="font-semibold">Not Yet Registered On-Chain</p>
                  <p className="leading-relaxed">
                    The hospital has not linked this campaign to a smart contract ID yet. Check back after verification or use Razorpay.
                  </p>
                </div>
              )
            ) : (
              <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4 space-y-3 shadow-2xs">
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[11px] text-amber-900 leading-relaxed">
                  <strong>Honest Escrow Notice:</strong> Razorpay payments (UPI / Card / NetBanking) are <strong>NOT held by the smart contract</strong>. Only Web3 wallet donations enter 30% / 40% / 30% milestone escrow.
                </div>

                <button
                  type="button"
                  onClick={handleRazorpayGuestFlow}
                  disabled={isProcessing}
                  className="w-full min-h-[46px] bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white py-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-2 shadow-xs"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    {isProcessing
                      ? 'Initializing Razorpay...'
                      : `Donate ₹${amountInr.toLocaleString()} via Razorpay`}
                  </span>
                </button>
              </div>
            )}

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#6B7280] text-center">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
              <span>
                Any 80G tax receipt generated on MediTrust is a <strong>sample</strong> certificate unless issued by a registered organisation.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
