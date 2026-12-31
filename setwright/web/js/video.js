// Turns canvas frames into an MP4 (H.264, no sound), all on this PC with the encoder of the browser.
const FPS = 30;
const bytes = (...parts) => {
  const list = parts.map(p => typeof p === "string" ? new TextEncoder().encode(p) : p instanceof Uint8Array ? p : new Uint8Array(p)), all = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of list) { all.set(p, at); at += p.length; }
  return all;
};
const u16 = (...v) => v.flatMap(n => [n >> 8 & 255, n & 255]), u32 = (...v) => v.flatMap(n => [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255]);
const box = (type, ...parts) => { const body = bytes(...parts); return bytes(u32(body.length + 8), type, body); };
const full = (type, flags, ...parts) => box(type, u32(flags), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** A plain MP4 with its index at the front, which phones and Instagram read. samples: [{data, key}] */
export function mp4(samples, avcC, w, h) {
  const n = samples.length, time = n * 1000, scale = FPS * 1000, keys = samples.flatMap((s, i) => s.key ? [i + 1] : []);
  const moov = start => {
    const entry = box("avc1", u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
      box("avcC", avcC), box("colr", "nclx", u16(1, 1, 1), [0]));
    const table = box("stbl", full("stsd", 0, u32(1), entry), full("stts", 0, u32(1, n, 1000)), full("stss", 0, u32(keys.length, ...keys)),
      full("stsc", 0, u32(1, 1, n, 1)), full("stsz", 0, u32(0, n, ...samples.map(s => s.data.length))), full("stco", 0, u32(1, start)));
    return box("moov", full("mvhd", 0, u32(0, 0, scale, time, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, new Uint8Array(24), u32(2)),
      box("trak", full("tkhd", 3, u32(0, 0, 1, 0, time, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(w * 65536, h * 65536)),
        box("mdia", full("mdhd", 0, u32(0, 0, scale, time), u16(0x55c4, 0)), full("hdlr", 0, u32(0), "vide", u32(0, 0, 0), "Video\0"),
          box("minf", full("vmhd", 1, u16(0, 0, 0, 0)), box("dinf", full("dref", 0, u32(1), full("url ", 1))), table))));
  };
  const head = box("ftyp", "isom", u32(512), "isomiso2avc1mp41"), start = head.length + moov(0).length + 8;
  return bytes(head, moov(start), box("mdat", ...samples.map(s => s.data)));
}

/** draw(t) paints the canvas for a point in time in seconds. Returns the MP4 as a Blob. */
export async function record(canvas, draw, seconds, progress = () => {}, stopped = () => false) {
  const base = {width: canvas.width, height: canvas.height, bitrate: 12e6, framerate: FPS, latencyMode: "quality"};
  let config = null;
  for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42e028"]) {
    if (globalThis.VideoEncoder && (await VideoEncoder.isConfigSupported({...base, codec}).catch(() => ({}))).supported) { config = {...base, codec}; break; }
  }
  if (!config) throw new Error("This PC cannot create videos. The image works without it.");
  const samples = [];
  let avcC = null, failed = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength), found = meta?.decoderConfig?.description;
      chunk.copyTo(data);
      if (found) avcC = new Uint8Array(found.buffer ? found.buffer.slice(found.byteOffset, found.byteOffset + found.byteLength) : found.slice(0));
      samples.push({data, key: chunk.type === "key"});
    },
    error: e => { failed = e; },
  });
  try {
    encoder.configure(config);
    const count = Math.round(seconds * FPS);
    for (let i = 0; i < count; i++) {
      if (failed) throw failed;
      if (stopped()) return null;
      draw(i / FPS);
      const frame = new VideoFrame(canvas, {timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS)});
      encoder.encode(frame, {keyFrame: i % FPS === 0});
      frame.close();
      if (i % 5 === 0) progress(i / count);
      do await new Promise(r => setTimeout(r)); while (encoder.encodeQueueSize > 4 && !failed);
    }
    await encoder.flush();
    if (failed || !avcC || samples.length !== count) throw failed || new Error("The video could not be created.");
  } finally { if (encoder.state !== "closed") encoder.close(); }
  return new Blob([mp4(samples, avcC, canvas.width, canvas.height)], {type: "video/mp4"});
}
