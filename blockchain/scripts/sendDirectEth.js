const { ethers } = require("hardhat");

async function main() {
  const signers = await ethers.getSigners();
  const sender = signers[0]; // 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266

  const targetAccounts = [
    "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", // Account #1
    "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", // Account #2
    "0x90F79bf6EB2c4f870365E785982E1f101E93b906"  // Account #3
  ];

  console.log("\n=======================================================");
  console.log("💸 SENDING DIRECT ETH TRANSFERS TO TEST METAMASK ACCOUNTS");
  console.log("=======================================================");

  for (const addr of targetAccounts) {
    const balBefore = await ethers.provider.getBalance(addr);
    console.log(`\nSending 1.0 ETH to ${addr}...`);
    
    const tx = await sender.sendTransaction({
      to: addr,
      value: ethers.parseEther("1.0")
    });
    await tx.wait();
    
    const balAfter = await ethers.provider.getBalance(addr);
    console.log(`✅ Sent! Tx Hash: ${tx.hash}`);
    console.log(`💰 Balance: ${ethers.formatEther(balBefore)} -> ${ethers.formatEther(balAfter)} ETH`);
  }

  console.log("\n=======================================================\n");
}

main().catch(console.error);
