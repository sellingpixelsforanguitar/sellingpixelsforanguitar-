const { getStore } = require("@netlify/blobs");

const store = getStore("pixelwall");

const SITE = (process.env.SITE_URL || process.env.URL || "").replace(/\/$/, "");

const CONFIG = {
  product: "EPAYTEST",                                                 // sandbox code
  formUrl: "https://rc-epay.esewa.com.np/api/epay/main/v2/form",       // sandbox form
  statusUrl: "https://rc.esewa.com.np/api/epay/transaction/status/",   // sandbox status check
  callbackUrl: SITE + "/.netlify/functions/esewaCallback",
  siteUrl: SITE + "/",
  nprPerPixel: 13,                                                     // PLACEHOLDER: rupees per pixel
  grid: 500,
  holdMinutes: 30,
};

const json = (statusCode, obj) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Cache-Control": "no-store",
  },
  body: JSON.stringify(obj),
});

const rectOk = r => ["x1", "y1", "x2", "y2"].every(k => Number.isInteger(r[k]))
  && r.x1 >= 0 && r.y1 >= 0 && r.x2 < CONFIG.grid && r.y2 < CONFIG.grid
  && r.x1 <= r.x2 && r.y1 <= r.y2;
const overlaps = (a, b) => a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1;
const area = b => (b.x2 - b.x1 + 1) * (b.y2 - b.y1 + 1);

// Read every JSON value stored under a prefix
async function listJson(prefix) {
  const { blobs } = await store.list({ prefix });
  const out = [];
  for (const b of blobs) out.push(await store.get(b.key, { type: "json" }));
  return out;
}

// Paid pixels plus unpaid orders still on hold
async function takenBlocks() {
  const out = await listJson("wall/");
  const cutoff = Date.now() - CONFIG.holdMinutes * 60000;
  for (const o of await listJson("orders/")) {
    if (o && o.status === "pending" && o.createdAt > cutoff) out.push(...o.blocks);
  }
  return out;
}

module.exports = { store, CONFIG, json, rectOk, overlaps, area, listJson, takenBlocks };
