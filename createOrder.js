const crypto = require("crypto");
const { store, CONFIG, json, rectOk, overlaps, area, takenBlocks } = require("../lib/shared");

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return json(204, {});
  if (event.httpMethod !== "POST") return json(405, { error: "Use POST." });

  let body;
  try { body = JSON.parse(event.body || "{}"); } catch (e) { return json(400, { error: "Bad request." }); }
  const { name, phone = "", blocks } = body;

  if (typeof name !== "string" || !name.trim() || name.length > 30)
    return json(400, { error: "Enter a valid name." });
  if (!Array.isArray(blocks) || blocks.length === 0 || blocks.length > 20)
    return json(400, { error: "Select pixels first." });

  const clean = [];
  for (const b of blocks) {
    if (!rectOk(b)) return json(400, { error: "Invalid pixel area." });
    if (b.imageData && (typeof b.imageData !== "string"
        || !b.imageData.startsWith("data:image/") || b.imageData.length > 200000))
      return json(400, { error: "That picture is too large." });
    clean.push({
      x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2,
      color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : "#e9a13b",
      name: String(b.name || "").slice(0, 30),
      message: String(b.message || "").slice(0, 100),
      imageData: b.imageData || "",
    });
  }

  for (let i = 0; i < clean.length; i++)
    for (let j = i + 1; j < clean.length; j++)
      if (overlaps(clean[i], clean[j])) return json(400, { error: "Your cart has overlapping pixels." });

  const taken = await takenBlocks();
  if (clean.some(c => taken.some(t => overlaps(c, t))))
    return json(409, { error: "Some pixels were just claimed. Remove them from your cart and try again." });

  const pixels = clean.reduce((n, b) => n + area(b), 0);
  const amount = (pixels * CONFIG.nprPerPixel).toFixed(2);
  const uuid = "pw-" + Date.now() + "-" + crypto.randomBytes(4).toString("hex");

  await store.setJSON("orders/" + uuid, {
    name: name.trim(), phone: String(phone).slice(0, 15),
    blocks: clean, pixels, amount, status: "pending", createdAt: Date.now(),
  });

  const message = `total_amount=${amount},transaction_uuid=${uuid},product_code=${CONFIG.product}`;
  const signature = crypto.createHmac("sha256", process.env.ESEWA_SECRET)
    .update(message).digest("base64");

  return json(200, {
    formUrl: CONFIG.formUrl,
    fields: {
      amount, tax_amount: "0", total_amount: amount, transaction_uuid: uuid,
      product_code: CONFIG.product, product_service_charge: "0",
      product_delivery_charge: "0",
      success_url: CONFIG.callbackUrl,
      failure_url: CONFIG.callbackUrl + "?failure=1",
      signed_field_names: "total_amount,transaction_uuid,product_code",
      signature,
    },
  });
};
