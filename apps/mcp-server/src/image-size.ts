/** Read pixel dimensions from PNG / JPEG / WebP / SVG headers without decoding (no native deps). */
export function imageSize(buf: Buffer, file: string): { width: number; height: number; format: string } {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), format: 'png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buf[i + 1]!;
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7), format: 'jpeg' };
      }
      i += 2 + len;
    }
    throw new Error(`${file}: could not find JPEG dimensions`);
  }
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3), format: 'webp' };
    if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, format: 'webp' };
    if (chunk === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1, format: 'webp' };
    }
  }
  const head = buf.toString('utf8', 0, Math.min(buf.length, 4096));
  if (/<svg[\s>]/i.test(head)) {
    const vb = head.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    const w = head.match(/<svg[^>]*\swidth\s*=\s*["']([\d.]+)/i);
    const h = head.match(/<svg[^>]*\sheight\s*=\s*["']([\d.]+)/i);
    if (w && h) return { width: +w[1]!, height: +h[1]!, format: 'svg' };
    if (vb) return { width: +vb[1]!, height: +vb[2]!, format: 'svg' };
    throw new Error(`${file}: SVG has neither width/height nor viewBox`);
  }
  throw new Error(`${file}: unsupported image format (PNG, JPEG, WebP, SVG are supported)`);
}
