const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const STORE_PATH =
  process.env.KUCOIN_BROKER_STORE_FILE ||
  path.join(process.cwd(), "data", "kucoin-broker-store.json");

const initialState = () => ({
  version: 1,
  users: {},
  swaps: {},
  kucoinExchanges: {},
  supportMessages: {},
  audit: [],
});

const ensureStore = () => {
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });

  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify(initialState(), null, 2), "utf8");
  }
};

const readStore = () => {
  ensureStore();

  try {
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
    return {
      ...initialState(),
      ...parsed,
      users: parsed.users || {},
      swaps: parsed.swaps || {},
      kucoinExchanges: parsed.kucoinExchanges || {},
      supportMessages: parsed.supportMessages || {},
      audit: Array.isArray(parsed.audit) ? parsed.audit : [],
    };
  } catch {
    return initialState();
  }
};

const writeStore = (state) => {
  ensureStore();
  const tmpPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmpPath, STORE_PATH);
};

const mutateStore = (mutator) => {
  const state = readStore();
  const result = mutator(state);
  writeStore(state);
  return result;
};

const nowIso = () => new Date().toISOString();

const createId = (prefix) => `${prefix}_${crypto.randomUUID()}`;

const appendAudit = (state, event) => {
  state.audit.push({
    id: createId("audit"),
    at: nowIso(),
    ...event,
  });

  if (state.audit.length > 5000) {
    state.audit = state.audit.slice(state.audit.length - 5000);
  }
};

module.exports = {
  appendAudit,
  createId,
  mutateStore,
  nowIso,
  readStore,
  writeStore,
};
