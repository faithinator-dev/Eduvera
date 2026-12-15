const mongoose = require("mongoose");

require("dotenv").config();

const uri = process.env.MONGODB_URI;

function classify(error) {
  const message = String(error?.message || "");
  if (/ENOTFOUND/i.test(message)) return "DNS resolution failed. Verify the Atlas cluster host and spelling.";
  if (/authentication failed|bad auth/i.test(message)) return "Authentication failed. Verify the database username and password.";
  if (/whitelist|ip.*not.*allowed|network/i.test(message)) return "Network access may be blocked. Check MongoDB Atlas network access and IP allowlist.";
  if (/timed out|server selection/i.test(message)) return "Connection timed out. Check DNS, network access, and database availability.";
  return "MongoDB connection failed. Verify the URI, credentials, and cluster status.";
}

async function main() {
  if (!uri) {
    console.error("MongoDB diagnostic failed: MONGODB_URI is not configured.");
    process.exitCode = 1;
    return;
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: Number(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS || 10000),
    });
    console.log("MongoDB diagnostic succeeded.");
  } catch (error) {
    console.error("MongoDB diagnostic failed.");
    console.error(classify(error));
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

if (require.main === module) main();
