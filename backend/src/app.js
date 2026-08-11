const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");

const swapRoutes = require("./routes/swapRoutes");
const kucoinRoutes = require("./routes/kucoinRoutes");
const adminRoutes = require("./routes/adminRoutes");
const supportRoutes = require("./routes/supportRoutes");
const errorHandler = require("./middleware/errorHandler");
const rateLimiter = require("./middleware/rateLimiter");
const { requestResponseLogger } = require("./utils/requestLogger");

function parseTrustProxy(value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "true") {
    return true;
  }
  if (normalized === "false" || normalized === "") {
    return false;
  }

  const numericValue = Number(normalized);
  return Number.isInteger(numericValue) ? numericValue : value;
}

const app = express();
const trustProxy = parseTrustProxy(
  process.env.TRUST_PROXY,
  process.env.NODE_ENV === "production" ? false : 1
);

const allowedOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.set("trust proxy", trustProxy);
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error("Not allowed by CORS"));
    },
  })
);
app.use(express.json({ limit: "64kb" }));
app.use(requestResponseLogger);
if (process.env.NODE_ENV !== "production") {
  app.use(morgan("dev"));
}
app.use(rateLimiter);

app.get("/health", (_, res) => {
  res.json({ success: true, status: "ok" });
});

app.use("/api", swapRoutes);
app.use("/api", kucoinRoutes);
app.use("/api", adminRoutes);
app.use("/api", supportRoutes);

app.use(errorHandler);

module.exports = app;
