const startServer = async ({ connect, listen, logger = console }) => {
  if (typeof connect !== "function" || typeof listen !== "function") {
    throw new TypeError("Startup requires database and listen functions.");
  }

  try {
    await connect();
  } catch (error) {
    logger.error("DATABASE_STARTUP_FAILED:", error?.name || "Error");
    throw new Error("Eduvera startup failed because the database is unavailable.");
  }

  logger.info("DATABASE_READY");
  return listen();
};

module.exports = { startServer };
