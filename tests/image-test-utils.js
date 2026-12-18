const fs = require("node:fs");
const crypto = require("node:crypto");

function visualPayloadHash(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.toString("hex", 0, 8) === "89504e470d0a1a0a") {
    const chunks = [];
    let offset = 8;
    while (offset < bytes.length) {
      const size = bytes.readUInt32BE(offset);
      const type = bytes.toString("ascii", offset + 4, offset + 8);
      if (type === "IDAT") chunks.push(bytes.subarray(offset + 8, offset + 8 + size));
      offset += size + 12;
      if (type === "IEND") break;
    }
    return crypto.createHash("sha256").update(Buffer.concat(chunks)).digest("hex");
  }
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) throw new Error(`Invalid JPEG marker in ${file}`);
    while (bytes[offset] === 0xff) offset++;
    const markerStart = offset - 1;
    const marker = bytes[offset++];
    if (marker === 0xda) return crypto.createHash("sha256").update(bytes.subarray(markerStart)).digest("hex");
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    offset += bytes.readUInt16BE(offset);
  }
  throw new Error(`JPEG scan missing in ${file}`);
}

module.exports = { visualPayloadHash };
