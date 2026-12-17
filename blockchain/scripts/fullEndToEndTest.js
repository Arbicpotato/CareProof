const { ethers } = require("hardhat");
const { getDeployedContractAddress } = require("./contractConfig");

async function main() {
  console.log("\n==========================================================================");
  console.log("🏥 MEDITRUST AI: FRESH CAMPAIGN END-TO-END BLOCKCHAIN SUITE");
  console.log("==========================================================================\n");

  const signers = await ethers.getSigners();
  const donor = signers[0];     // Account #0: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 (Donor)
  const auditor = signers[1];   // Account #1: 0x70997970C51812dc3A010C7d01b50e0d17dc79C8 (Hospital Auditor & Recipient)

  const contractAddress = getDeployedContractAddress();
  const MediTrustFactory = await ethers.getContractFactory("MediTrustCrowdfunding");
  
  const contractAsDonor = MediTrustFactory.attach(contractAddress).connect(donor);
  const contractAsAuditor = MediTrustFactory.attach(contractAddress).connect(auditor);

  const recipientAddress = auditor.address;

  // 1. Create a Fresh Campaign #4
  console.log("🆕 1. CREATING FRESH ON-CHAIN CAMPAIGN APPEAL (#4)");
  console.log("--------------------------------------------------------------------------");
  const targetWei = ethers.parseEther("10.0");
  const createTx = await contractAsAuditor.createCampaign(recipientAddress, targetWei, 365, "QmFreshMedicalAppealCID");
  await createTx.wait();
  
  const newCampaignId = await contractAsAuditor.campaignCount();
  console.log(`✅ Fresh Campaign Created On-Chain! Campaign ID: #${newCampaignId}`);

  // Initial State Check
  const donorBalStart = await ethers.provider.getBalance(donor.address);
  const recipientBalStart = await ethers.provider.getBalance(recipientAddress);
  const contractBalStart = await ethers.provider.getBalance(contractAddress);

  console.log(`\n📊 WALLET BALANCES BEFORE DONATION & PAYOUT:`);
  console.log(`   👤 Donor Wallet:     ${ethers.formatEther(donorBalStart)} ETH`);
  console.log(`   🏥 Recipient Wallet: ${ethers.formatEther(recipientBalStart)} ETH`);
  console.log(`   🔒 Contract Escrow:  ${ethers.formatEther(contractBalStart)} ETH\n`);

  // 2. Donor Sends 3.0 ETH Donation to new Campaign
  const donationAmount = ethers.parseEther("3.0");
  console.log("💳 2. DONOR MAKES ON-CHAIN DONATION (3.0 ETH)");
  console.log("--------------------------------------------------------------------------");
  console.log(`Sending 3.0 ETH donation from Donor Wallet to Smart Contract Escrow...`);
  const donateTx = await contractAsDonor.donateToCampaign(newCampaignId, { value: donationAmount });
  const donateReceipt = await donateTx.wait();
  
  console.log(`✅ DONATION SUCCESSFUL!`);
  console.log(`   Tx Hash: ${donateReceipt.hash}`);
  console.log(`   Block Number: ${donateReceipt.blockNumber}`);
  console.log(`   Gas Used: ${donateReceipt.gasUsed.toString()}`);

  const contractBalAfterDonate = await ethers.provider.getBalance(contractAddress);
  console.log(`🔒 Escrow Vault Balance AFTER Donation: ${ethers.formatEther(contractBalAfterDonate)} ETH\n`);

  // 3. Hospital Auditor Verifies Campaign
  console.log("🔑 3. HOSPITAL AUDITOR VERIFIES CAMPAIGN ON-CHAIN");
  console.log("--------------------------------------------------------------------------");
  console.log("Authorizing & signing hospital clinical audit verification on-chain...");
  const verifyTx = await contractAsAuditor.verifyCampaign(newCampaignId);
  const verifyReceipt = await verifyTx.wait();
  console.log(`✅ CAMPAIGN VERIFIED ON-CHAIN! Tx Hash: ${verifyReceipt.hash}\n`);

  // 4. Release Milestone Tranche 1 (30% Payout = 0.9 ETH)
  console.log("💸 4. RELEASING MILESTONE TRANCHE 1 (30% = +0.90 ETH PAYOUT)");
  console.log("--------------------------------------------------------------------------");
  console.log("Releasing Tranche 1 payout from Escrow Vault to Recipient Wallet...");
  const tranche1Tx = await contractAsAuditor.releaseMilestoneTranche(newCampaignId, 0);
  const tranche1Receipt = await tranche1Tx.wait();

  console.log(`✅ TRANCHE 1 RELEASED TO RECIPIENT WALLET!`);
  console.log(`   Tx Hash: ${tranche1Receipt.hash}`);

  // Final Summary
  console.log("\n==========================================================================");
  console.log("🎉 ALL END-TO-END BLOCKCHAIN TRANSACTIONS COMPLETED SUCCESSFULLY!");
  console.log("==========================================================================");
  const donorBalFinal = await ethers.provider.getBalance(donor.address);
  const recipientBalFinal = await ethers.provider.getBalance(recipientAddress);
  const contractBalFinal = await ethers.provider.getBalance(contractAddress);

  console.log(`👤 Donor Final Balance:     ${ethers.formatEther(donorBalFinal)} ETH`);
  console.log(`🏥 Recipient Final Balance: ${ethers.formatEther(recipientBalFinal)} ETH`);
  console.log(`🔒 Escrow Contract Balance: ${ethers.formatEther(contractBalFinal)} ETH`);
  console.log(`📈 Net Recipient Gain:      +${ethers.formatEther(recipientBalFinal - recipientBalStart)} ETH!`);
  console.log("==========================================================================\n");
}

main().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
