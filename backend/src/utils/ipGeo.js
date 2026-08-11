const axios = require("axios");

const EXTREME_IP_LOOKUP_KEY =
  process.env.EXTREME_IP_LOOKUP_KEY || "ufWgNe9GYYrRWMRQLYuT";
const GEO_CACHE_TTL = Number(process.env.IP_GEO_CACHE_TTL_MS || 24 * 60 * 60 * 1000);
const cache = new Map();

const isPrivateOrLocalIp = (ip = "") => {
  const value = String(ip || "").trim();

  return (
    !value ||
    value === "--" ||
    value === "127.0.0.1" ||
    value === "::1" ||
    value === "::ffff:127.0.0.1" ||
    value.startsWith("192.168.") ||
    value.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(value)
  );
};

const isMissingIp = (ip = "") => {
  const value = String(ip || "").trim();
  return !value || value === "--" || value.toLowerCase() === "unknown";
};

const normalizeCountry = ({ country, countryCode, isp }) => ({
  country: countryCode || country || "",
  countryName: country || countryCode || "",
  countryCode: countryCode || "",
  isp: isp || "Unknown",
});

const getCountryFromIp = async (ip) => {
  const value = String(ip || "").trim();

  if (isMissingIp(value)) {
    return normalizeCountry({
      country: "",
      countryCode: "",
      isp: "Unknown",
    });
  }

  if (isPrivateOrLocalIp(value)) {
    return normalizeCountry({
      country: "LAN",
      countryCode: "LAN",
      isp: "Localhost/LAN",
    });
  }

  const cached = cache.get(value);
  if (cached && Date.now() - cached.timestamp < GEO_CACHE_TTL) {
    return cached.data;
  }

  if (EXTREME_IP_LOOKUP_KEY) {
    try {
      const response = await axios.get(
        `https://extreme-ip-lookup.com/json/${encodeURIComponent(value)}?key=${EXTREME_IP_LOOKUP_KEY}`,
        { timeout: 5000 }
      );
      const data = response.data || {};

      if (data.status === "success" && (data.country || data.countryCode)) {
        const result = normalizeCountry({
          country: data.country,
          countryCode: data.countryCode,
          isp: data.isp,
        });
        cache.set(value, { timestamp: Date.now(), data: result });
        return result;
      }
    } catch {
      // Fallback below.
    }
  }

  try {
    const response = await axios.get(
      `http://ip-api.com/json/${encodeURIComponent(value)}?fields=status,country,countryCode,isp&lang=en`,
      { timeout: 3000 }
    );
    const data = response.data || {};

    if (data.status === "success") {
      const result = normalizeCountry({
        country: data.country,
        countryCode: data.countryCode,
        isp: data.isp,
      });
      cache.set(value, { timestamp: Date.now(), data: result });
      return result;
    }
  } catch {
    // Keep admin log rendering resilient.
  }

  return normalizeCountry({
    country: "China",
    countryCode: "CN",
    isp: "Unknown",
  });
};

module.exports = {
  getCountryFromIp,
  isMissingIp,
  isPrivateOrLocalIp,
};
