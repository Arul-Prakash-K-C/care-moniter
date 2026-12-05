import { describe, expect, it } from 'vitest';
import { crc32, createZip } from '$lib/server/care/export';

const text = (value: string) => new TextEncoder().encode(value);

/** Reads a store-only ZIP back through its central directory (what unzip tools do). */
function readZip(zip: Uint8Array) {
	const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
	const end = zip.length - 22;
	expect(view.getUint32(end, true)).toBe(0x06054b50);
	const count = view.getUint16(end + 10, true);
	let at = view.getUint32(end + 16, true);
	const entries: { name: string; data: Uint8Array; crc: number }[] = [];
	for (let i = 0; i < count; i++) {
		expect(view.getUint32(at, true)).toBe(0x02014b50);
		expect(view.getUint16(at + 10, true)).toBe(0); // stored
		const crc = view.getUint32(at + 16, true);
		const size = view.getUint32(at + 20, true);
		const nameLength = view.getUint16(at + 28, true);
		const offset = view.getUint32(at + 42, true);
		const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
		expect(view.getUint32(offset, true)).toBe(0x04034b50);
		const localNameLength = view.getUint16(offset + 26, true);
		const start = offset + 30 + localNameLength + view.getUint16(offset + 28, true);
		entries.push({ name, data: zip.subarray(start, start + size), crc });
		at += 46 + nameLength;
	}
	return entries;
}

describe('crc32', () => {
	it('matches the standard check values', () => {
		expect(crc32(text('123456789'))).toBe(0xcbf43926);
		expect(crc32(new Uint8Array())).toBe(0);
		expect(crc32(text('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339);
	});
});

describe('createZip', () => {
	it('round-trips names, bytes and checksums', () => {
		const binary = new Uint8Array(70_000).map((_, index) => index % 251);
		const zip = createZip([
			{ name: 'facts.json', data: text('{"a":1}') },
			{ name: 'originals/001-2025-03-14-discharge_summary/page-1.png', data: binary },
			{ name: 'empty.txt', data: new Uint8Array() },
			{ name: 'தமிழ்.txt', data: text('வணக்கம்') }
		]);
		const entries = readZip(zip);
		expect(entries.map((entry) => entry.name)).toEqual([
			'facts.json',
			'originals/001-2025-03-14-discharge_summary/page-1.png',
			'empty.txt',
			'தமிழ்.txt'
		]);
		expect(new TextDecoder().decode(entries[0].data)).toBe('{"a":1}');
		expect([...entries[1].data]).toEqual([...binary]);
		expect(entries[2].data.length).toBe(0);
		expect(new TextDecoder().decode(entries[3].data)).toBe('வணக்கம்');
		for (const entry of entries) expect(entry.crc).toBe(crc32(entry.data));
	});

	it('writes an empty archive as just the end record', () => {
		const zip = createZip([]);
		expect(zip.length).toBe(22);
		expect(readZip(zip)).toEqual([]);
	});
});
