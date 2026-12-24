// A plain, uncompressed zip, enough to save the private workspace.
const table = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zip(files) {
  const encoder = new TextEncoder();
  const parts = [];
  const central = [];
  let at = 0;
  const record = (size, fields) => { const v = new DataView(new ArrayBuffer(size)); for (const [pos, bytes, value] of fields) if (bytes === 4) v.setUint32(pos, value, true); else v.setUint16(pos, value, true); return new Uint8Array(v.buffer); };
  for (const [path, text] of Object.entries(files)) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    const sum = crc(data);
    // 0x0800: names are UTF-8. 0x5821 is 1 January 2024, so the same files always give the same zip.
    parts.push(record(30, [[0, 4, 0x04034b50], [4, 2, 20], [6, 2, 0x0800], [12, 2, 0x5821], [14, 4, sum], [18, 4, data.length], [22, 4, data.length], [26, 2, name.length]]), name, data);
    central.push(record(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [8, 2, 0x0800], [14, 2, 0x5821], [16, 4, sum], [20, 4, data.length], [24, 4, data.length], [28, 2, name.length], [42, 4, at]]), name);
    at += 30 + name.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const total = Object.keys(files).length;
  return new Blob([...parts, ...central, record(22, [[0, 4, 0x06054b50], [8, 2, total], [10, 2, total], [12, 4, size], [16, 4, at]])]);
}
