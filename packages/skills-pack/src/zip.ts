/** @codex { "id": "pithy.skills-pack.zip", "title": "Deterministic Zip Writer", "category": "feature", "risk": "low" } */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/**
 * The CRC-32 (IEEE) of `data`, as zip stores it.
 *
 * @param data - The bytes to checksum.
 * @returns The checksum as an unsigned 32-bit integer.
 */
/** @codexApi {"parent":"pithy.skills-pack.zip","name":"crc32","stability":"experimental","signature":"(data: Uint8Array) => number"} */
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @codexApi {"parent":"pithy.skills-pack.zip","name":"ZipFile","stability":"experimental","signature":"interface ZipFile { path: string; data: Uint8Array }"} */
/** One file to store: a relative `/`-separated path and its bytes. */
export interface ZipFile {
  path: string;
  data: Uint8Array;
}

// 1980-01-01 00:00 in DOS format: ((1980 - 1980) << 9) | (1 << 5) | 1.
const DOS_DATE = 0x21;
const UTF8_FLAG = 0x0800;
const FILE_ATTRS = 0o100644 << 16;

/**
 * Builds an uncompressed (STORE) zip whose bytes depend only on the files:
 * entries sorted by path, a fixed 1980-01-01 timestamp and fixed attributes.
 *
 * @param files - The files to store.
 * @returns The zip archive.
 * @throws On a duplicate, absolute or `..` path.
 */
/** @codexApi {"parent":"pithy.skills-pack.zip","name":"createZip","stability":"experimental","signature":"(files: ZipFile[]) => Buffer"} */
export function createZip(files: ZipFile[]): Buffer {
  const sorted = [...files].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0
  );
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  sorted.forEach((file, i) => {
    if (i > 0 && sorted[i - 1].path === file.path) {
      throw new Error(`duplicate zip path: ${file.path}`);
    }
    if (/^\/|(^|\/)\.\.(\/|$)|\\/.test(file.path)) {
      throw new Error(`unsafe zip path: ${file.path}`);
    }
    const name = Buffer.from(file.path, 'utf8');
    const data = Buffer.from(file.data);
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(0, 8); // STORE
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // made by: Unix, 2.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(UTF8_FLAG, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(FILE_ATTRS >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += 30 + name.length + data.length;
  });

  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(sorted.length, 8);
  end.writeUInt16LE(sorted.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
