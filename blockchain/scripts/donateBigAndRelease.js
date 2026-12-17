const { ethers } = require("hardhat");
const { getDeployedContractAddress } = require("./contractConfig");

async function main() {
  const signers = await ethers.getSigners();
  const donor = signers[0];   // 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
  const owner = signers[1];   // 0x70997970C51812dc3A010C7d01b50e0d17dc79C8

  const contractAddress = getDeployedContractAddress();
  const MediTrustOwner = await ethers.getContractFactory("MediTrustCrowdfunding", owner);
  const contractOwner = MediTrustOwner.attach(contractAddress);

  const MediTrustDonor = await ethers.getContractFactory("MediTrustCrowdfunding", donor);
  const contractDonor = MediTrustDonor.attach(contractAddress);

  console.log("\n=======================================================");
  console.log("💎 BIG ETH DONATION & MILESTONE PAYOUT ROUTINE");
  console.log("=======================================================");

  // 1. Send 5.0 ETH Donation to Campaign #1
  const donateAmountWei = ethers.parseEther("5.0");
  console.log(`\n1. Donating 5.0 ETH (~$15,000 USD) from Donor Wallet to Campaign #1 Escrow...`);
  const donateTx = await contractDonor.donateToCampaign(1, { value: donateAmountWei });
  await donateTx.wait();
  console.log(`✅ 5.0 ETH Donation Dispatched! Tx Hash: ${donateTx.hash}`);

  // Check Recipient Balance Before Payout
  const campaign = await contractOwner.campaigns(1);
  const recipientAddr = campaign.recipient;
  const balBefore = await ethers.provider.getBalance(recipientAddr);
  console.log(`\n💰 Recipient Wallet (${recipientAddr}) Balance BEFORE Payout: ${ethers.formatEther(balBefore)} ETH`);

  // 2. Release Milestone Tranche 2 (40% of raised funds = 2.0 ETH Payout!)
  console.log("\n💸 2. Executing Milestone Tranche 2 Release (40% = +2.000 ETH Payout)...");
  const releaseTx = await contractOwner.releaseMilestoneTranche(1, 1);
  await releaseTx.wait();
  console.log(`✨ Milestone Tranche 2 Released! Tx Hash: ${releaseTx.hash}`);

  // Check Recipient Balance After Payout
  const balAfter = await ethers.provider.getBalance(recipientAddr);
  console.log(`\n🎉 Recipient Wallet Balance AFTER Payout: ${ethers.formatEther(balAfter)} ETH`);
  console.log(`📈 Net Received In Wallet: +${ethers.formatEther(balAfter - balBefore)} ETH!`);
  console.log("=======================================================\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
