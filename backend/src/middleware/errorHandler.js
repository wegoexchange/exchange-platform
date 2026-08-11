const errorHandler = (err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  const message =
    status >= 500 && process.env.NODE_ENV === "production"
      ? "Internal server error"
      : err.message || "Internal server error";

  if (process.env.NODE_ENV !== "production" || status >= 500) {
    console.error(err);
  }

  res.status(status).json({
    success: false,
    error: message
  });
};

module.exports = errorHandler;
