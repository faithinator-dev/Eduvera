const mongoose = require("mongoose");

const connectDB = async () => {
  // Let startup orchestration decide whether the application can listen.
  // Never terminate the process from inside this reusable connection module.
  const connection = await mongoose.connect(process.env.MONGODB_URI);
  console.info("MongoDB connection established.");
  return connection;
};

module.exports = connectDB;
