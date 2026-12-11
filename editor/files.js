// Files the editor hands over: images made small enough for an SVG, and a ZIP
// of settings.txt with the images it uses. Everything runs in this browser.

// ------------------------------------------------------------- images --

/** True for an animated WebP (an ANIM chunk), which a canvas would flatten to one frame. */
const animatedWebp = (b) => {
  for (let i = 12; i + 4 <= Math.min(b.length, 4096); i++) {
    if (b[i] === 0x41 && b[i + 1] === 0x4e && b[i + 2] === 0x49 && b[i + 3] === 0x4d) return true; // "ANIM"
  }
  return false;
};

/**
 * A still image (png, jpg, webp) scaled down to fit maxW x maxH and turned greyscale,
 * as the profile shows it anyway (same weights as the SVG saturate filter, so the
 * result looks the same). JPEG, or PNG when the image has transparency.
 * Returns {bytes, ext, width, height}, or null for animations and when the
 * result would not be smaller than the original.
 */
export async function shrinkImage(bytes, type, { maxW, maxH = maxW, quality = 0.86 }) {
  if (!/^image\/(png|jpeg|webp)$/.test(type) || (type === "image/webp" && animatedWebp(bytes))) return null;
  const bitmap = await createImageBitmap(new Blob([bytes], { type }));
  const s = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const width = Math.max(1, Math.round(bitmap.width * s)), height = Math.max(1, Math.round(bitmap.height * s));
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  const img = ctx.getImageData(0, 0, width, height), d = img.data;
  let alpha = false;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i + 1] = d[i + 2] = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    if (d[i + 3] < 255) alpha = true;
  }
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise((ok) => canvas.toBlob(ok, alpha ? "image/png" : "image/jpeg", quality));
  const out = new Uint8Array(await blob.arrayBuffer());
  return out.length < bytes.length ? { bytes: out, ext: alpha ? "png" : "jpg", width, height } : null;
}

export const kb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

// ---------------------------------------------------------------- zip --

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (bytes) => {
  let c = ~0;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
};

/**
 * A ZIP file of {path: string | Uint8Array}. Entries are stored, not compressed:
 * the images already are, and settings.txt is a few KB.
 */
export function zip(files, date = new Date()) {
  const enc = new TextEncoder(), parts = [], dir = [];
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  let offset = 0;
  for (const [path, content] of Object.entries(files)) {
    const data = typeof content === "string" ? enc.encode(content) : content, name = enc.encode(path), crc = crc32(data);
    // fields shared by the local header (from offset 4) and the central directory entry (from offset 6)
    const common = (v, at) => {
      v.setUint16(at, 20, true); v.setUint16(at + 2, 0x0800, true); // version 2.0, UTF-8 names
      v.setUint16(at + 4, 0, true); v.setUint16(at + 6, time, true); v.setUint16(at + 8, day, true); // stored
      v.setUint32(at + 10, crc, true); v.setUint32(at + 14, data.length, true); v.setUint32(at + 18, data.length, true);
      v.setUint16(at + 22, name.length, true);
    };
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); common(local, 4);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); common(central, 6);
    central.setUint32(42, offset, true);
    parts.push(local, name, data);
    dir.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const size = dir.reduce((s, x) => s + x.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  const count = Object.keys(files).length;
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...dir, end], { type: "application/zip" });
}
