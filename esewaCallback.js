const { store, CONFIG, overlaps, listJson } = require("../lib/shared");

const back = result => ({
  statusCode: 302,
  headers: { Location: CONFIG.siteUrl + "?result=" + result },
  body: "",
});

exports.handler = async (event) => {
  const qs = event.queryStringParameters || {};
  if (qs.failure) return back("failure");

  try {
    const payload = JSON.parse(Buffer.from(String(qs.data || ""), "base64").toString("utf8"));
    const uuid = String(payload.transaction_uuid || "");
    if (!/^pw-\d+-[a-f0-9]+$/.test(uuid)) return back("failure");

    const key = "orders/" + uuid;
    const order = await store.get(key, { type: "json" });
    if (!order) return back("failure");
    if (order.status === "paid") return back("success");
    if (order.status !== "pending") return back("failure");

    // Ask eSewa directly; never trust the redirect data alone
    const url = `${CONFIG.statusUrl}?product_code=${CONFIG.product}&total_amount=${order.amount}&transaction_uuid=${uuid}`;
    const s = await (await fetch(url)).json();

    if (s.status !== "COMPLETE") return back("failure"); // stays pending, released after the hold

    const amountOk = Number(s.total_amount) === Number(order.amount);
    if (s.transaction_uuid !== uuid || s.product_code !== CONFIG.product || !amountOk) {
      await store.setJSON(key, { ...order, status: "review" });
      console.error("Mismatch, needs manual review:", uuid);
      return back("failure");
    }

    // Someone may have taken these pixels while this customer paid
    const wall = await listJson("wall/");
    if (wall.some(w => order.blocks.some(b => overlaps(b, w)))) {
      await store.setJSON(key, { ...order, status: "review" });
      console.error("Paid but pixels taken, refund needed:", uuid);
      return back("failure");
    }

    await store.setJSON(key, { ...order, status: "paid", esewaRef: s.transaction_code || "", paidAt: Date.now() });
    for (let i = 0; i < order.blocks.length; i++) {
      await store.setJSON("wall/" + uuid + "_" + i, order.blocks[i]);
    }
    return back("success");
  } catch (err) {
    console.error(err);
    return back("failure");
  }
};
