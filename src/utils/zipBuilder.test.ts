import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { buildZipBuffer, buildZipBytes, crc32, isValidZipBytes } from './zipBuilder';

test('crc32 matches standard IEEE 802.3 checksum', () => {
  assert.equal(crc32(Buffer.from('123456789', 'utf8')), 0xcbf43926);
});

test('buildZipBuffer produces valid PKZIP headers for multiple files', () => {
  const zip = buildZipBuffer([
    { name: 'gbc-extension/manifest.json', content: '{"manifest_version":3}' },
    { name: 'gbc-extension/hello.txt', content: 'GBC Global Foods' },
  ]);

  assert.equal(isValidZipBytes(zip), true);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
  assert.equal(zip.readUInt16LE(zip.length - 12), 2);
  assert.ok(zip.includes(Buffer.from('gbc-extension/manifest.json', 'utf8')));
  assert.ok(zip.includes(Buffer.from('GBC Global Foods', 'utf8')));
});

test('buildZipBytes supports DEFLATE compression and directory entries', () => {
  const repeated = 'GBC Global Foods LLC Export CRM '.repeat(25);
  const zipBytes = buildZipBytes(
    [
      { name: 'gbc-whatsapp-extension/', content: new Uint8Array(0) },
      { name: 'gbc-whatsapp-extension/readme.txt', content: repeated },
    ],
    {
      compress: (data) => zlib.deflateRawSync(data),
    }
  );

  assert.equal(isValidZipBytes(zipBytes), true);
  // Compressed archive should be significantly smaller than raw repeated string
  assert.ok(zipBytes.length < repeated.length);
  // HTML payload must fail isValidZipBytes check
  assert.equal(isValidZipBytes(new TextEncoder().encode('<!doctype html><html></html>')), false);
});
