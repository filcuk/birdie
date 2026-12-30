// Files the app saves on the device, timelines and mixes: their JSON, compressed with gzip.

/** Birdie timeline. */
export const COMPOSITION_EXTENSION = '.bit';
/** Birdie mix. */
export const MIX_EXTENSION = '.bim';

/** Compresses a file's text. The type is a plain one, so browsers keep the file's extension. */
export async function packText(text: string): Promise<Blob> {
  const packed = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(packed).arrayBuffer()], { type: 'application/octet-stream' });
}

/**
 * The text of a file; null if it is damaged. Told by its first bytes rather than
 * its name, so the uncompressed JSON of earlier versions reads too.
 */
export async function unpackText(file: Blob): Promise<string | null> {
  try {
    const [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    if (a !== 0x1f || b !== 0x8b) return await file.text();
    return await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  } catch {
    return null;
  }
}
