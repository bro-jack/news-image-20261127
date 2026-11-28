// News-image entry: copies the entry.png beside this file to the output
// directory (MAKEFUN_OUTPUT_DIR, or /output by default), after validating
// it first: the file must exist, be at most 1 MiB, and be a 1024x1024
// JPEG (dimensions read from the JPEG SOF marker in its header).
// Node 22, standard library only. Exits 1 with an error if validation fails.

import { copyFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_BYTES = 1048576;
const EXPECTED_WIDTH = 1024;
const EXPECTED_HEIGHT = 1024;

function fail(message: string): never {
  console.error(`entry validation failed: ${message}`);
  process.exit(1);
}

// Read JPEG dimensions from the Start Of Frame marker in the header.
// Walks the JPEG segments (SOI, APPn, DQT, DHT, ...) until a SOF0/SOF1/
// SOF2 marker, whose payload holds height and width as 16-bit big-endian.
function jpegDimensions(buf: Buffer): { width: number; height: number } {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    fail('entry.png is not a JPEG (missing SOI marker)');
  }
  let offset = 2;
  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) {
      fail(`entry.png is not a valid JPEG (bad marker at offset ${offset})`);
    }
    const marker = buf[offset + 1];
    // Standalone markers with no length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xda) {
      fail('entry.png has no SOF marker before the scan data');
    }
    const length = buf.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length > buf.length) {
      fail('entry.png has a truncated JPEG segment');
    }
    // SOF0, SOF1, SOF2 (baseline, extended sequential, progressive).
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      return { width, height };
    }
    offset += 2 + length;
  }
  fail('entry.png has no SOF marker');
}

const entryPath = new URL('./entry.png', import.meta.url);

if (!existsSync(entryPath)) {
  fail('entry.png is missing');
}
const size = statSync(entryPath).size;
if (size > MAX_BYTES) {
  fail(`entry.png is ${size} bytes, over the 1 MiB limit`);
}
const { width, height } = jpegDimensions(readFileSync(entryPath));
if (width !== EXPECTED_WIDTH || height !== EXPECTED_HEIGHT) {
  fail(`entry.png is ${width}x${height}, expected 1024x1024`);
}

// A well-formed JPEG ends with the End Of Image marker (0xFF 0xD9) as its
// last two bytes; anything else means the file was cut short mid-encode.
const tail = readFileSync(entryPath).subarray(size - 2);
if (tail.length < 2 || tail[0] !== 0xff || tail[1] !== 0xd9) {
  fail('entry.png is truncated (missing JPEG End Of Image marker)');
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
copyFileSync(entryPath, join(outDir, 'entry.png'));
console.log(`copied entry.png (${size} bytes, ${width}x${height}) to ${outDir}`);
