const notFoundHandler = (req, res) => {
  res.status(404).send("Page not found.");
};

const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  const candidateStatus = Number(error?.statusCode || error?.status);
  const status = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus < 500
    ? candidateStatus
    : 500;

  // Do not log request bodies, database messages, connection strings, or stacks.
  console.error("REQUEST_ERROR:", error?.name || "Error");

  if (status >= 500) {
    return res.status(500).send("Something went wrong. Please try again later.");
  }

  const message = error?.expose === true && typeof error.message === "string"
    ? error.message
    : "The request could not be completed.";

  return res.status(status).send(message);
};

module.exports = { notFoundHandler, errorHandler };
