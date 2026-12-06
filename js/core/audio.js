// Audio helpers for voice recording and the built-in voice. Pure functions, no browser APIs.

export const TRAINING_SAMPLE_RATE = 22050;

/** Encode mono Float32 samples (-1..1) as a 16-bit PCM WAV file. */
export function encodeWav(samples, sampleRate = TRAINING_SAMPLE_RATE) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

/** Read a 16-bit mono WAV produced by encodeWav back into samples (used for checks and playback). */
export function decodeWav(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = v.getUint32(24, true);
  const n = v.getUint32(40, true) / 2;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = v.getInt16(44 + i * 2, true) / 0x8000;
  return { samples: out, sampleRate };
}

/** Peak and RMS level. */
export function levels(samples) {
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
    sum += samples[i] * samples[i];
  }
  return { peak, rms: samples.length ? Math.sqrt(sum / samples.length) : 0 };
}

/**
 * Trim leading and trailing silence, keeping a little natural padding.
 * Silence is judged in 10 ms windows relative to the clip's own loudest window.
 */
export function trimSilence(samples, sampleRate, { padSeconds = 0.2, relThreshold = 0.06 } = {}) {
  const win = Math.max(1, Math.round(sampleRate * 0.01));
  const energies = [];
  for (let i = 0; i < samples.length; i += win) {
    let s = 0;
    const end = Math.min(samples.length, i + win);
    for (let j = i; j < end; j++) s += samples[j] * samples[j];
    energies.push(Math.sqrt(s / (end - i)));
  }
  const max = Math.max(0, ...energies);
  if (max < 1e-4) return samples.slice(0, 0);
  const th = max * relThreshold;
  let first = energies.findIndex((e) => e >= th);
  let last = energies.length - 1;
  while (last > first && energies[last] < th) last--;
  const pad = Math.round(sampleRate * padSeconds);
  const start = Math.max(0, first * win - pad);
  const stop = Math.min(samples.length, (last + 1) * win + pad);
  return samples.slice(start, stop);
}

/** Linear-interpolation resampler (used where OfflineAudioContext is unavailable). */
export function resample(samples, from, to) {
  if (from === to) return samples;
  const ratio = from / to;
  const n = Math.round((samples.length * to) / from);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * ratio;
    const i0 = Math.floor(x);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    out[i] = samples[i0] + (samples[i1] - samples[i0]) * (x - i0);
  }
  return out;
}

/** Plain-language quality notes for one recorded clip. */
export function clipQuality({ duration, peak, rms }) {
  const notes = [];
  if (duration < 0.6) notes.push('Very short — was the whole sentence recorded?');
  if (peak >= 0.99) notes.push('Too loud: the sound is clipping. Move a little further from the microphone.');
  else if (peak < 0.08 || rms < 0.01) notes.push('Very quiet. Move closer to the microphone or speak up a little.');
  return notes;
}
