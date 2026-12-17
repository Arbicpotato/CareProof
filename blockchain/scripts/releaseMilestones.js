const { ethers } = require("hardhat");
const { getDeployedContractAddress } = require("./contractConfig");

async function main() {
  const signers = await ethers.getSigners();
  const owner = signers.length > 1 ? signers[1] : signers[0];

  const contractAddress = getDeployedContractAddress();

  const MediTrust = await ethers.getContractFactory("MediTrustCrowdfunding", owner);
  const contract = MediTrust.attach(contractAddress);

  console.log("\n=============================================");
  console.log("🏥 AUTOMATED ON-CHAIN MILESTONE RELEASE ROUTINE");
  console.log("=============================================");

  let campaign = await contract.campaigns(1);
  console.log(`📍 Contract Address: ${contractAddress}`);
  console.log(`🎯 Campaign #1 Raised Amount: ${ethers.formatEther(campaign.raisedAmount)} ETH`);
  console.log(`🏥 Recipient Wallet Address: ${campaign.recipient}`);

  // Check recipient balance before
  const balBefore = await ethers.provider.getBalance(campaign.recipient);
  console.log(`\n💰 Recipient Wallet Balance BEFORE Release: ${ethers.formatEther(balBefore)} ETH`);

  // Release Milestone Tranche 1 (30%)
  console.log("\n💸 Executing Smart Contract Release for Milestone Tranche 1 (30% Payout)...");
  const tx1 = await contract.releaseMilestoneTranche(1, 0);
  await tx1.wait();
  console.log(`✨ Milestone Tranche 1 Released successfully! Tx Hash: ${tx1.hash}`);

  const balAfter = await ethers.provider.getBalance(campaign.recipient);
  console.log(`\n🎉 Recipient Wallet Balance AFTER Release: ${ethers.formatEther(balAfter)} ETH`);
  console.log("=============================================\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
