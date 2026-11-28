const { json, listJson } = require("../lib/shared");

// Public list of paid pixels; no customer details are included
exports.handler = async () => json(200, await listJson("wall/"));
