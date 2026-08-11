const crypto = require("crypto");

const sessions = new Map();
const SESSION_TTL_MS = Number(process.env.ADMIN_SESSION_TTL_MS || 12 * 60 * 60 * 1000);

const createAdminSession = () => {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(token, expiresAt);
  return { token, expiresAt };
};

const deleteAdminSession = (token) => sessions.delete(token);

const requireAdminSession = (req, res, next) => {
  const now = Date.now();
  for (const [token, expiresAt] of sessions.entries()) {
    if (expiresAt <= now) sessions.delete(token);
  }

  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : "";
  if (!token || !sessions.has(token)) {
    res.status(401).json({ success: false, error: "Admin login required" });
    return;
  }
  next();
};

module.exports = { createAdminSession, deleteAdminSession, requireAdminSession };
