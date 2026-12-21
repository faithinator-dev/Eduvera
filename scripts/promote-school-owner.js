require("dotenv").config();

const mongoose = require("mongoose");
const User = require("../models/User");

const schoolId = String(process.env.SCHOOL_ID || "").trim();
const ownerUserId = String(process.env.OWNER_USER_ID || "").trim();

const isObjectId = (value) => /^[a-f0-9]{24}$/i.test(value);

const run = async () => {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required.");
  }
  if (!isObjectId(schoolId) || !isObjectId(ownerUserId)) {
    throw new Error("Set valid SCHOOL_ID and OWNER_USER_ID values before running this script.");
  }

  await mongoose.connect(process.env.MONGODB_URI);

  const owner = await User.findOne({
    _id: ownerUserId,
    school: schoolId
  }).select("role");

  if (!owner) {
    throw new Error("The selected user was not found inside the selected school.");
  }

  if (owner.role === "school_super_admin") {
    console.log("The selected account is already a School Super Admin.");
    return;
  }

  if (owner.role !== "school_admin") {
    throw new Error("Only an existing school_admin account can be promoted. Verify the owner identity first.");
  }

  owner.role = "school_super_admin";
  await owner.save();

  console.log("School owner role updated successfully.");
};

run()
  .catch((error) => {
    console.error("OWNER PROMOTION FAILED:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
