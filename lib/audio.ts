const MAX_BYTES = 4 * 1024 * 1024;
const SAMPLE_RATE = 16_000;
const CHUNK_SECONDS = 120;
const MAX_SECONDS = 290;

const DIRECT_TYPES = /^audio\/(webm|mp4|x-m4a|m4a|mpeg|mp3|wav|x-wav|wave|ogg|flac)$/;

export function recordingType() {
  const types = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

// NaN or Infinity when the file doesn't say, which is common in browser recordings
function duration(file: File) {
  return new Promise<number>((resolve) => {
    const audio = new Audio(URL.createObjectURL(file));
    audio.onloadedmetadata = audio.onerror = () => {
      URL.revokeObjectURL(audio.src);
      resolve(audio.duration);
    };
  });
}

/** Files that are too big or long for one request, or in another format, are re-encoded as short WAV pieces. */
export async function prepareFile(file: File): Promise<Blob[]> {
  const fits = file.size <= MAX_BYTES && DIRECT_TYPES.test(file.type);
  if (fits && (await duration(file)) <= MAX_SECONDS) return [file];

  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    const audio = await context.decodeAudioData(await file.arrayBuffer());
    const samples = mixDown(audio);
    const chunks: Blob[] = [];
    let start = 0;
    while (start < samples.length) {
      const end = findPause(samples, start + CHUNK_SECONDS * SAMPLE_RATE);
      chunks.push(encodeWav(samples.subarray(start, end)));
      start = end;
    }
    return chunks;
  } catch {
    throw new Error('That file could not be read as audio.');
  } finally {
    context.close();
  }
}

function mixDown(audio: AudioBuffer) {
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / audio.numberOfChannels;
  }
  return mono;
}

// Cuts at the quietest moment of the last four seconds so words are not split in half
function findPause(samples: Float32Array, limit: number) {
  if (limit >= samples.length) return samples.length;
  const window = SAMPLE_RATE / 10;
  let best = limit;
  let quietest = Infinity;
  for (let at = limit - 4 * SAMPLE_RATE; at + window <= limit; at += window) {
    let energy = 0;
    for (let i = at; i < at + window; i++) energy += samples[i] * samples[i];
    if (energy < quietest) {
      quietest = energy;
      best = at + window / 2;
    }
  }
  return best;
}

function encodeWav(samples: Float32Array) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const ascii = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));

  ascii(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));

  return new Blob([view.buffer], { type: 'audio/wav' });
}
