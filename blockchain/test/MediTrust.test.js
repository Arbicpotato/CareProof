const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("MediTrustCrowdfunding Contract", function () {
  let MediTrust;
  let contract;
  let owner;
  let hospitalRecipient;
  let donor1;
  let donor2;

  const targetAmount = ethers.parseEther("1.0"); // 1 ETH target
  const durationInDays = 30;
  const ipfsHash = "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco";

  beforeEach(async function () {
    [owner, hospitalRecipient, donor1, donor2] = await ethers.getSigners();
    MediTrust = await ethers.getContractFactory("MediTrustCrowdfunding");
    contract = await MediTrust.deploy();
    await contract.waitForDeployment();
  });

  describe("Deployment & Initial State", function () {
    it("Should set the contract deployer as the owner", async function () {
      expect(await contract.owner()).to.equal(owner.address);
    });

    it("Should start with campaignCount equal to 0", async function () {
      expect(await contract.campaignCount()).to.equal(0);
    });
  });

  describe("Campaign Creation", function () {
    it("Should create a campaign and initialize 3-tranche milestone structure", async function () {
      const tx = await contract.createCampaign(
        hospitalRecipient.address,
        targetAmount,
        durationInDays,
        ipfsHash
      );

      const receipt = await tx.wait();
      expect(await contract.campaignCount()).to.equal(1);

      const campaign = await contract.campaigns(1);
      expect(campaign.recipient).to.equal(hospitalRecipient.address);
      expect(campaign.targetAmount).to.equal(targetAmount);
      expect(campaign.raisedAmount).to.equal(0);
      expect(campaign.ipfsHash).to.equal(ipfsHash);
      expect(campaign.isHospitalVerified).to.be.false;
      expect(campaign.isClaimed).to.be.false;
      expect(campaign.currentMilestoneStep).to.equal(0);

      // Verify Milestones
      const m0 = await contract.campaignMilestones(1, 0);
      expect(m0.description).to.equal("Initial Hospital Admission Deposit");
      expect(m0.payoutPercent).to.equal(30);
      expect(m0.isReleased).to.be.false;

      const m1 = await contract.campaignMilestones(1, 1);
      expect(m1.description).to.equal("Surgical Procedure & Therapy Execution");
      expect(m1.payoutPercent).to.equal(40);
      expect(m1.isReleased).to.be.false;

      const m2 = await contract.campaignMilestones(1, 2);
      expect(m2.description).to.equal("Post-Op Recovery & Discharge Settlement");
      expect(m2.payoutPercent).to.equal(30);
      expect(m2.isReleased).to.be.false;
    });

    it("Should revert if target amount is zero", async function () {
      await expect(
        contract.createCampaign(hospitalRecipient.address, 0, durationInDays, ipfsHash)
      ).to.be.revertedWith("Target amount must be greater than zero");
    });
  });

  describe("Donations", function () {
    beforeEach(async function () {
      await contract.createCampaign(hospitalRecipient.address, targetAmount, durationInDays, ipfsHash);
    });

    it("Should accept donations and update campaign raised amount and donor mappings", async function () {
      const donationVal = ethers.parseEther("0.5");

      await expect(contract.connect(donor1).donateToCampaign(1, { value: donationVal }))
        .to.emit(contract, "DonationReceived")
        .withArgs(1, donor1.address, donationVal);

      const campaign = await contract.campaigns(1);
      expect(campaign.raisedAmount).to.equal(donationVal);

      const donorDonation = await contract.donations(1, donor1.address);
      expect(donorDonation).to.equal(donationVal);
    });

    it("Should revert if donation value is zero", async function () {
      await expect(
        contract.connect(donor1).donateToCampaign(1, { value: 0 })
      ).to.be.revertedWith("Donation must be greater than zero");
    });
  });

  describe("Hospital Verification & Milestone Tranche Release", function () {
    beforeEach(async function () {
      await contract.createCampaign(hospitalRecipient.address, targetAmount, durationInDays, ipfsHash);
      await contract.connect(donor1).donateToCampaign(1, { value: ethers.parseEther("1.0") });
    });

    it("Should allow owner to verify campaign", async function () {
      await expect(contract.verifyCampaign(1))
        .to.emit(contract, "CampaignVerified")
        .withArgs(1);

      const campaign = await contract.campaigns(1);
      expect(campaign.isHospitalVerified).to.be.true;
    });

    it("Should revert milestone release if campaign is unverified", async function () {
      await expect(
        contract.releaseMilestoneTranche(1, 0)
      ).to.be.revertedWith("Campaign must be hospital-verified before milestone release");
    });

    it("Should release milestone tranches to recipient and transfer funds", async function () {
      await contract.verifyCampaign(1);

      const initialRecipientBalance = await ethers.provider.getBalance(hospitalRecipient.address);

      // Release Tranche 0 (30% of 1 ETH = 0.3 ETH)
      await expect(contract.releaseMilestoneTranche(1, 0))
        .to.emit(contract, "MilestoneReleased")
        .withArgs(1, 0, ethers.parseEther("0.3"));

      const postTranche0Balance = await ethers.provider.getBalance(hospitalRecipient.address);
      expect(postTranche0Balance - initialRecipientBalance).to.equal(ethers.parseEther("0.3"));

      const m0 = await contract.campaignMilestones(1, 0);
      expect(m0.isReleased).to.be.true;

      const campaign = await contract.campaigns(1);
      expect(campaign.currentMilestoneStep).to.equal(1);
    });

    it("Should revert if trying to release the same milestone tranche twice", async function () {
      await contract.verifyCampaign(1);
      await contract.releaseMilestoneTranche(1, 0);

      await expect(
        contract.releaseMilestoneTranche(1, 0)
      ).to.be.revertedWith("Milestone tranche already released");
    });

    it("Should set campaign as fully claimed when all 3 tranches are released", async function () {
      await contract.verifyCampaign(1);
      await contract.releaseMilestoneTranche(1, 0); // Step 0 (30%)
      await contract.releaseMilestoneTranche(1, 1); // Step 1 (40%)
      await contract.releaseMilestoneTranche(1, 2); // Step 2 (30%)

      const campaign = await contract.campaigns(1);
      expect(campaign.isClaimed).to.be.true;
      expect(campaign.currentMilestoneStep).to.equal(3);
    });
  });

  describe("Payout safety and refunds", function () {
    const value = ethers.parseEther("1.0");
    beforeEach(async function () {
      await contract.createCampaign(hospitalRecipient.address, targetAmount, durationInDays, ipfsHash);
      await contract.connect(donor1).donateToCampaign(1, { value });
    });
    async function expire() {
      await ethers.provider.send("evm_increaseTime", [31 * 24 * 60 * 60]);
      await ethers.provider.send("evm_mine");
    }

    it("Should have no payout path that skips verification", async function () {
      expect(contract.claimFunds).to.equal(undefined);
    });

    it("Should refund donors once an unverified campaign expires, only once", async function () {
      await expect(contract.connect(donor1).refund(1)).to.be.revertedWith("Funding period active");
      await expire();
      await expect(contract.connect(donor2).refund(1)).to.be.revertedWith("Nothing to refund");
      await expect(contract.connect(donor1).refund(1)).to.changeEtherBalance(donor1, value);
      await expect(contract.connect(donor1).refund(1)).to.be.revertedWith("Nothing to refund");
    });

    it("Should not refund a verified campaign", async function () {
      await contract.verifyCampaign(1);
      await expire();
      await expect(contract.connect(donor1).refund(1)).to.be.revertedWith("Verified campaigns are not refundable");
    });

    it("Should not mark campaign as claimed if step 2 is released before steps 0 and 1", async function () {
      await contract.verifyCampaign(1);
      await contract.releaseMilestoneTranche(1, 2);
      expect((await contract.campaigns(1)).isClaimed).to.be.false;
    });

    it("Should revert createCampaign with zero recipient address", async function () {
      await expect(
        contract.createCampaign(ethers.ZeroAddress, targetAmount, durationInDays, ipfsHash)
      ).to.be.revertedWith("Recipient address cannot be zero");
    });
  });
});
