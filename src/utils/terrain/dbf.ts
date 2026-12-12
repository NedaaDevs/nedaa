// Build-only: reads a dBASE table, such as a raster's value attribute table.

/** Every record, each field's text trimmed; deleted records are skipped. */
export const parseDbf = (bytes: Uint8Array): Record<string, string>[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const recordCount = view.getUint32(4, true);
  const headerSize = view.getUint16(8, true);
  const recordSize = view.getUint16(10, true);
  const decoder = new TextDecoder("latin1");

  const fields: { name: string; offset: number; size: number }[] = [];
  let offset = 1;
  for (let at = 32; at < headerSize - 1 && bytes[at] !== 0x0d; at += 32) {
    const name = decoder.decode(bytes.subarray(at, at + 11)).replace(/\0.*$/, "");
    const size = bytes[at + 16];
    fields.push({ name, offset, size });
    offset += size;
  }

  const records: Record<string, string>[] = [];
  for (let r = 0; r < recordCount; r++) {
    const start = headerSize + r * recordSize;
    // An asterisk marks a deleted record.
    if (bytes[start] === 0x2a) continue;
    const record: Record<string, string> = {};
    for (const f of fields) {
      const text = bytes.subarray(start + f.offset, start + f.offset + f.size);
      record[f.name] = decoder.decode(text).trim();
    }
    records.push(record);
  }
  return records;
};
