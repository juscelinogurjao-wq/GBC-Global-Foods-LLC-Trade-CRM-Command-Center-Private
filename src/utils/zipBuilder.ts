export interface ZipEntryInput {
  name: string;
  content: string | Uint8Array;
}

export interface BuildZipOptions {
  /** Optional raw-deflate compressor (e.g. zlib.deflateRawSync). Uses DEFLATE (method 8) when provided. */
  compress?: (data: Uint8Array) => Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const textEncoder = new TextEncoder();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.length;
  }
  const out = new Uint8Array(new ArrayBuffer(total));
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

function isPureAscii(bytes: Uint8Array): boolean {
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] > 0x7f) return false;
  }
  return true;
}

/**
 * Checks whether a byte buffer has valid PKZIP Local File Header and End-Of-Central-Directory signatures.
 */
export function isValidZipBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 22) return false;
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    return false;
  }
  // Standard ZIP without comment has EOCD at bytes.length - 22; also scan last 64KB in case of comment
  const minStart = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minStart; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Builds a standard PKZIP archive into a Uint8Array (browser + Node.js compatible).
 * Uses STORE (method 0) by default or DEFLATE (method 8) when options.compress is supplied.
 */
export function buildZipBytes(
  entries: ZipEntryInput[],
  options?: BuildZipOptions
): Uint8Array<ArrayBuffer> {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, '');
    const isDir = cleanName.endsWith('/');
    const nameBytes = textEncoder.encode(cleanName);
    const rawDataBytes: Uint8Array = isDir
      ? new Uint8Array(0)
      : typeof entry.content === 'string'
        ? textEncoder.encode(entry.content)
        : new Uint8Array(entry.content);

    const crc = isDir ? 0 : crc32(rawDataBytes);
    let payloadBytes: Uint8Array = rawDataBytes;
    let method = 0; // STORE

    if (!isDir && options?.compress && rawDataBytes.length > 0) {
      const deflated = options.compress(rawDataBytes);
      if (deflated.length < rawDataBytes.length) {
        payloadBytes = deflated;
        method = 8; // DEFLATE
      }
    }

    const versionNeeded = method === 8 || isDir ? 20 : 10;
    const flags = isPureAscii(nameBytes) ? 0x0000 : 0x0800;
    const externalAttr = isDir ? 0x00000010 : 0x00000020;

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, versionNeeded, true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payloadBytes.length, true);
    lv.setUint32(22, rawDataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);

    localParts.push(localHeader, nameBytes, payloadBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // MS-DOS / PKZIP 2.0
    cv.setUint16(6, versionNeeded, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payloadBytes.length, true);
    cv.setUint32(24, rawDataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, externalAttr, true);
    cv.setUint32(42, offset, true);

    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + payloadBytes.length;
  }

  const centralDirBuffer = concatUint8Arrays(centralParts);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralDirBuffer.length, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return concatUint8Arrays([...localParts, centralDirBuffer, eocd]);
}

/**
 * Node.js Buffer wrapper around buildZipBytes.
 */
export function buildZipBuffer(
  entries: ZipEntryInput[],
  options?: BuildZipOptions
): Buffer {
  return Buffer.from(buildZipBytes(entries, options));
}
