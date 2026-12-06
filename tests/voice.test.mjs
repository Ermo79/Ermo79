import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, decodeWav, levels, trimSilence, resample, clipQuality } from '../js/core/audio.js';
import { crc32, zipParts } from '../js/core/zip.js';
import { BASE_SENTENCES, sentencesFromText, buildScript, metadataCsv, checkVoiceConfig, clipFilename } from '../js/core/voice.js';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tone = (n, amp = 0.5, rate = 22050) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * 220 * i) / rate));

test('WAV round trip keeps samples and rate', () => {
  const s = tone(1000);
  const wav = encodeWav(s, 22050);
  assert.equal(wav.length, 44 + 2000);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  const back = decodeWav(wav);
  assert.equal(back.sampleRate, 22050);
  assert.equal(back.samples.length, 1000);
  for (let i = 0; i < 1000; i += 97) assert.ok(Math.abs(back.samples[i] - s[i]) < 1e-3);
});

test('trimSilence removes quiet edges and keeps padding', () => {
  const rate = 22050;
  const sig = new Float32Array(rate * 3);
  sig.set(tone(rate), rate); // 1 s silence, 1 s tone, 1 s silence
  const t = trimSilence(sig, rate, { padSeconds: 0.2 });
  assert.ok(t.length > rate && t.length < rate * 1.5, `length ${t.length}`);
  assert.equal(trimSilence(new Float32Array(1000), rate).length, 0);
});

test('levels, resample and quality notes', () => {
  const l = levels(tone(22050, 0.5));
  assert.ok(Math.abs(l.peak - 0.5) < 0.01 && Math.abs(l.rms - 0.3536) < 0.01);
  assert.equal(resample(tone(48000), 48000, 22050).length, 22050);
  assert.deepEqual(clipQuality({ duration: 3, peak: 0.5, rms: 0.1 }), []);
  assert.equal(clipQuality({ duration: 3, peak: 1, rms: 0.3 }).length, 1);
  assert.equal(clipQuality({ duration: 0.3, peak: 0.02, rms: 0.001 }).length, 2);
});

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('zip archive is readable by a standard unzip tool', () => {
  const wav = encodeWav(tone(500));
  const parts = zipParts([
    { name: 'ds/metadata.csv', data: 'clip_00001.wav|Hello “world”.\n' },
    { name: 'ds/wavs/clip_00001.wav', data: wav },
  ]);
  const buf = Buffer.concat(parts.map((p) => Buffer.from(p)));
  const dir = mkdtempSync(join(tmpdir(), 'zip-'));
  const file = join(dir, 'x.zip');
  writeFileSync(file, buf);
  const out = execFileSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(z.read("ds/metadata.csv").decode()); print(len(z.read("ds/wavs/clip_00001.wav")))', file]).toString();
  assert.match(out, /Hello “world”/);
  assert.match(out, new RegExp(`\\n${wav.length}\\n`));
});

test('recording script mixes manuscript sentences with base sentences, without duplicates', () => {
  assert.ok(BASE_SENTENCES.length >= 100);
  assert.equal(new Set(BASE_SENTENCES).size, BASE_SENTENCES.length);
  const ms = 'Short one. The lighthouse keeper counted the ships every evening. The lighthouse keeper counted the ships every evening! # Heading\nShe ran to the edge of the water and waited for the boat.';
  const s = sentencesFromText(ms);
  assert.ok(s.includes('The lighthouse keeper counted the ships every evening.'));
  assert.ok(!s.includes('Short one.'));
  const script = buildScript([ms]);
  const texts = script.map((l) => l.text.toLowerCase());
  assert.equal(new Set(texts).size, texts.length);
  assert.equal(new Set(script.map((l) => l.key)).size, script.length);
  assert.equal(script[1].key[0], 'm');
  assert.equal(buildScript([ms])[1].key, script[1].key, 'keys are stable');
});

test('metadata.csv strips pipes and newlines', () => {
  assert.equal(metadataCsv([{ file: clipFilename(1), text: 'a|b\nc' }]), 'clip_00001.wav|a b c\n');
});

test('voice config check accepts a Piper config and explains bad ones', () => {
  const cfg = JSON.parse(readFileSync(new URL('./fixtures/test-voice.onnx.json', import.meta.url)));
  assert.deepEqual(checkVoiceConfig(cfg), []);
  assert.equal(checkVoiceConfig({}).length, 3);
  assert.match(checkVoiceConfig({ ...cfg, phoneme_type: 'text' })[0], /not supported/);
});
