const express = require("express");
const { createId, mutateStore, nowIso, readStore } = require("../utils/localJsonStore");
const { requireAdminSession } = require("../middleware/adminAuth");

const router = express.Router();
const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
const text = (value, max) => String(value || "").trim().slice(0, max);

router.post("/support/messages", asyncHandler(async (req, res) => {
  const name = text(req.body?.name, 120);
  const email = text(req.body?.email, 254).toLowerCase();
  const topic = text(req.body?.topic, 120);
  const message = text(req.body?.message, 10000);

  if (!name || !/^\S+@\S+\.\S+$/.test(email) || !topic || message.length < 20) {
    res.status(400).json({ success: false, error: "Please complete all support form fields." });
    return;
  }

  const item = {
    id: createId("support"), name, email, topic, message,
    status: "new", adminNote: "", createdAt: nowIso(), updatedAt: nowIso(),
  };
  mutateStore((state) => { state.supportMessages[item.id] = item; });
  res.status(201).json({ success: true, data: { id: item.id, createdAt: item.createdAt } });
}));

router.get("/admin/support/messages", requireAdminSession, asyncHandler(async (req, res) => {
  const status = text(req.query?.status, 30);
  const q = text(req.query?.q, 200).toLowerCase();
  const messages = Object.values(readStore().supportMessages || {})
    .filter((item) => !status || status === "all" || item.status === status)
    .filter((item) => !q || JSON.stringify(item).toLowerCase().includes(q))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.set("Cache-Control", "no-store");
  res.json({ success: true, data: messages });
}));

router.patch("/admin/support/messages/:id", requireAdminSession, asyncHandler(async (req, res) => {
  const allowed = new Set(["new", "in_progress", "resolved"]);
  const status = text(req.body?.status, 30);
  const adminNote = text(req.body?.adminNote, 5000);
  let updated;
  mutateStore((state) => {
    const item = state.supportMessages[req.params.id];
    if (!item) return;
    if (status && allowed.has(status)) item.status = status;
    if (req.body?.adminNote !== undefined) item.adminNote = adminNote;
    item.updatedAt = nowIso();
    updated = item;
  });
  if (!updated) return res.status(404).json({ success: false, error: "Support message not found" });
  res.json({ success: true, data: updated });
}));

router.delete("/admin/support/messages/:id", requireAdminSession, asyncHandler(async (req, res) => {
  let removed = false;
  mutateStore((state) => { removed = Boolean(state.supportMessages[req.params.id]); delete state.supportMessages[req.params.id]; });
  if (!removed) return res.status(404).json({ success: false, error: "Support message not found" });
  res.json({ success: true });
}));

module.exports = router;
