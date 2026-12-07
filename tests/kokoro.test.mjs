import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { normalizeText, splitPunctuation, postProcessPhonemes, textToPhonemes, tokenize, styleOffset, VOCAB, MAX_TOKENS } from '../js/core/kokoro.js';
import { phonemize } from '../vendor/kokoro/phonemizer.js';

test('normalizeText spells out titles, money, years and times', () => {
  assert.equal(normalizeText('Dr. Smith paid $5.50 in 1984 at 3:05.'), 'Doctor Smith paid 5 dollars and 50 cents in 19 84 at 3 oh 5.');
  assert.equal(normalizeText('Mr. Lee owes £1.'), 'Mister Lee owes 1 pound.');
  assert.equal(normalizeText('pages 10-12'), 'pages 10 to 12');
  assert.equal(normalizeText('“Yes,” she said (quietly).'), '"Yes," she said «quietly».');
});

test('splitPunctuation keeps punctuation runs separate and complete', () => {
  const parts = splitPunctuation('Wait, what? No.');
  assert.equal(parts.map((p) => p.text).join(''), 'Wait, what? No.');
  assert.deepEqual(parts.filter((p) => p.match).map((p) => p.text), [', ', '? ', '.']);
});

test('postProcessPhonemes applies Kokoro fixes', () => {
  assert.equal(postProcessPhonemes('rˈɛd'), 'ɹˈɛd');
  assert.equal(postProcessPhonemes('nˈaɪnti'), 'nˈaɪndi');
});

test('tokenize wraps in pads, skips unknown symbols and truncates', () => {
  assert.deepEqual(tokenize('a.'), [0, VOCAB.a, VOCAB['.'], 0]);
  assert.deepEqual(tokenize('a\u0000'), [0, VOCAB.a, 0]);
  assert.equal(tokenize('a'.repeat(900)).length, MAX_TOKENS + 2);
  assert.equal(styleOffset(2), 0);
  assert.equal(styleOffset(12), 2560);
  assert.equal(styleOffset(9999), 256 * 509);
});

test('real phonemes from espeak-ng', async () => {
  const ph = await textToPhonemes('The keeper climbed the stairs, one by one.', phonemize);
  assert.match(ph, /kˈiːpɚ/);
  assert.match(ph, /, /);
  assert.ok(!/r/.test(ph), 'r is replaced by ɹ');
  assert.ok(tokenize(ph).length > 20);
});

test('built-in voice files are complete', () => {
  const dir = new URL('../vendor/kokoro/', import.meta.url);
  const m = JSON.parse(readFileSync(new URL('model.json', dir)));
  const h = createHash('sha256');
  let size = 0;
  for (const p of m.parts) {
    const b = readFileSync(new URL(p, dir));
    assert.ok(b.length <= 15 * 1024 * 1024, `${p} is small enough to host anywhere`);
    h.update(b);
    size += b.length;
  }
  assert.equal(size, m.size);
  assert.equal(h.digest('hex'), m.sha256);
  assert.equal(statSync(new URL('am_michael.bin', dir)).size, 510 * 256 * 4);
});

test('lighter built-in voice (Ryan) files are complete', () => {
  const dir = new URL('../vendor/ryan/', import.meta.url);
  const m = JSON.parse(readFileSync(new URL('model.json', dir)));
  const h = createHash('sha256');
  let size = 0;
  for (const p of m.parts) {
    const b = readFileSync(new URL(p, dir));
    assert.ok(b.length <= 15 * 1024 * 1024);
    h.update(b);
    size += b.length;
  }
  assert.equal(size, m.size);
  assert.equal(h.digest('hex'), m.sha256);
  const cfg = JSON.parse(readFileSync(new URL(m.config, dir)));
  assert.equal(cfg.espeak.voice, 'en-us');
  assert.equal(cfg.audio.sample_rate, 22050);
});
