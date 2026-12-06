// Personal voice: recording script, dataset metadata and voice-file checks. Pure functions.

/**
 * Original sentences written for this app. They cover the sounds of English broadly
 * (all vowels and consonant clusters, questions, exclamations, numbers spelled out,
 * quoted speech) so a trained voice can say words that never appear in the manuscripts.
 */
export const BASE_SENTENCES = [
  'The morning light crept slowly across the kitchen table.',
  'She folded the letter twice and slipped it into her coat pocket.',
  'Why would anyone leave the garden gate wide open at night?',
  'A thin layer of frost covered the windshield of the old truck.',
  'He measured the flour carefully, then added a pinch of salt.',
  'The children chased each other through the tall summer grass.',
  'Nobody expected the quiet librarian to win the chess tournament.',
  'Thunder rolled over the hills, and the dogs hid beneath the porch.',
  'Please bring three oranges, two lemons, and a jar of honey.',
  'The train to Boston leaves at a quarter past seven.',
  'I never thought I would miss the sound of that creaking staircase.',
  'Her grandmother kept every photograph in a shoebox under the bed.',
  'What a strange and wonderful thing it is to be remembered!',
  'The judge paused, adjusted his glasses, and read the verdict aloud.',
  'Wet leaves clung to the bottom of my boots all the way home.',
  'They argued about the map for an hour before admitting they were lost.',
  'A single candle flickered in the window of the empty farmhouse.',
  'The choir rehearsed the final hymn until their voices grew hoarse.',
  'If you listen closely, you can hear the river beyond the pines.',
  'My brother fixed the broken radio with a paperclip and some tape.',
  'The museum guard yawned, stretched, and checked his watch again.',
  'She whispered, "Don\'t tell anyone what you saw tonight."',
  'Fresh bread, strong coffee, and a good book make a perfect Sunday.',
  'The ship\'s bell rang twelve times as the fog rolled in.',
  'How many years has it been since we last spoke?',
  'The pharmacist explained the instructions twice, very patiently.',
  'Bright yellow kayaks drifted lazily down the shallow creek.',
  'An owl called softly from somewhere deep in the woods.',
  'He shrugged and said, "Maybe tomorrow will be different."',
  'The jury listened in silence as the witness described the storm.',
  'Six thick ropes held the canvas tent against the gusting wind.',
  'Our neighbor\'s cat sleeps on the warm hood of every parked car.',
  'Few things are as satisfying as a freshly swept floor.',
  'The professor scribbled an equation that nobody could quite follow.',
  'Rain drummed steadily on the tin roof of the shed.',
  'Would you rather travel to the mountains or the seashore?',
  'The blacksmith hammered the glowing iron into a graceful curve.',
  'Every Thursday, the market fills with the smell of roasted peppers.',
  'She laughed so hard that tears rolled down her cheeks.',
  'The engine sputtered, coughed twice, and finally roared to life.',
  'I found an old key buried in the sand near the lighthouse.',
  'Quietly, the nurse adjusted the pillow and dimmed the lamp.',
  'The orchestra tuned their instruments while the audience settled.',
  'Jagged cliffs rose sharply from the churning gray water.',
  'He promised to call on Wednesday, but the phone never rang.',
  'The recipe calls for butter, sugar, eggs, and vanilla.',
  'Young voices echoed through the gymnasium during the assembly.',
  'A gentle breeze carried the scent of lilacs through the yard.',
  'Is this the road that leads to the village on the hill?',
  'The detective noticed a faint smudge of mud on the doorframe.',
  'My father always hummed while he shaved in the morning.',
  'The zookeeper tossed a bucket of fish to the playful seals.',
  'Snow fell all night, burying the bicycles in the courtyard.',
  'Thank you for waiting; the doctor will see you shortly.',
  'Ancient stone walls divided the fields into crooked squares.',
  'She practiced the violin until her fingertips were sore.',
  'The bakery\'s neon sign buzzed and blinked in the darkness.',
  'Honestly, I can\'t remember the last time I felt this rested.',
  'Pale moonlight shimmered on the surface of the frozen pond.',
  'The mechanic wiped his hands and shook his head slowly.',
  'Vivid murals covered the brick walls of the narrow alley.',
  'Who left these muddy footprints all over the clean carpet?',
  'He read the poem twice before he understood its meaning.',
  'The waves crashed against the pier with a thunderous roar.',
  'Exactly forty-two people signed the petition by noon.',
  'Our journey began with a flat tire and a broken compass.',
  'The kettle whistled, and steam curled toward the ceiling.',
  'Squirrels gathered acorns beneath the enormous oak tree.',
  'Grief and joy often arrive at the very same door.',
  'She closed her eyes and counted slowly backward from ten.',
  'The carpenter sanded the edges until they were smooth as glass.',
  'Shall we walk along the beach before the sun goes down?',
  'A crowd gathered to watch the firefighters rescue the kitten.',
  'The garden was overgrown with roses, thistles, and ivy.',
  'Long after midnight, the city finally fell quiet.',
  'He apologized, though nobody could recall what he had done wrong.',
  'Fifteen minutes later, the bus still had not arrived.',
  'The violinist bowed deeply as the applause filled the hall.',
  'Patches of blue sky appeared between the drifting clouds.',
  'Is it true that you once sailed across the Atlantic alone?',
  'The old man fed the pigeons crumbs from a paper bag.',
  'Her handwriting was elegant, looping, and nearly impossible to read.',
  'Bring your umbrella; the forecast calls for heavy showers.',
  'The puppy tumbled over its own enormous paws.',
  'Every chapter ended with a question that kept me reading.',
  'Smoke rose lazily from the chimney of the cottage.',
  'I think the answer was hiding in plain sight all along.',
  'The surgeon worked with steady hands and total concentration.',
  'Wild horses galloped across the plain in a cloud of dust.',
  'Sometimes the bravest thing is simply to ask for help.',
  'The astronauts floated weightlessly inside the narrow capsule.',
  'Join us for supper on Friday; we\'re making vegetable soup.',
  'The cellar smelled of damp earth and forgotten apples.',
  'Thousands of fireflies blinked above the meadow at dusk.',
  'Do you believe that people can truly change?',
  'He tightened the last bolt and stepped back to admire his work.',
  'Gusts of wind rattled the shutters of the abandoned hotel.',
  'The teacher smiled warmly and handed back the graded essays.',
  'Somewhere in this city, someone is writing the story of us.',
  'At last, the long winter gave way to a brilliant spring.',
];

/** Split manuscript text into sentences suitable for recording (roughly 4 to 28 words). */
export function sentencesFromText(text) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  if (!flat) return [];
  const parts = flat.match(/[^.!?]+(?:[.!?]+["'”’)]*|$)/g) || [];
  return parts
    .map((s) => s.trim())
    .filter((s) => {
      const words = s.split(' ').length;
      return words >= 4 && words <= 28 && /[a-z]/i.test(s) && !/[#*_`|<>\[\]{}]/.test(s);
    });
}

/**
 * Build the recording script: the author's own sentences (so the voice learns their vocabulary)
 * interleaved with the base sentences. Duplicates are removed. Each line has a stable key.
 */
export function buildScript(manuscriptTexts = [], { maxOwn = 400 } = {}) {
  const seen = new Set();
  const own = [];
  for (const t of manuscriptTexts) {
    for (const s of sentencesFromText(t)) {
      const k = s.toLowerCase();
      if (!seen.has(k)) { seen.add(k); own.push(s); }
      if (own.length >= maxOwn) break;
    }
    if (own.length >= maxOwn) break;
  }
  const base = BASE_SENTENCES.filter((s) => !seen.has(s.toLowerCase()));
  const lines = [];
  let i = 0;
  let j = 0;
  while (i < base.length || j < own.length) {
    if (i < base.length) lines.push({ key: 'b' + String(i + 1).padStart(3, '0'), text: base[i++] });
    if (j < own.length) lines.push({ key: 'm' + sentenceKey(own[j]), text: own[j++] });
  }
  return lines;
}

/** Short stable hash used to key manuscript sentences. */
export function sentenceKey(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

/** Clip file name inside the dataset. */
export function clipFilename(index) {
  return 'clip_' + String(index).padStart(5, '0') + '.wav';
}

/** metadata.csv for Piper training: "file.wav|text" per line. Pipes and newlines are removed from text. */
export function metadataCsv(entries) {
  return entries.map((e) => `${e.file}|${e.text.replace(/[|\r\n]+/g, ' ').trim()}`).join('\n') + '\n';
}

/** Check a Piper voice config (.onnx.json). Returns a list of problems; empty means usable. */
export function checkVoiceConfig(cfg) {
  const problems = [];
  if (!cfg || typeof cfg !== 'object') return ['The voice settings file is not valid JSON.'];
  if (!cfg.audio || !Number.isFinite(cfg.audio.sample_rate) || cfg.audio.sample_rate < 8000) problems.push('Missing audio.sample_rate.');
  if (!cfg.espeak || typeof cfg.espeak.voice !== 'string' || !cfg.espeak.voice) problems.push('Missing espeak.voice (the language, such as en-us).');
  if (cfg.phoneme_type && cfg.phoneme_type !== 'espeak') problems.push(`Phoneme type "${cfg.phoneme_type}" is not supported; only espeak voices work.`);
  if (!cfg.phoneme_id_map || typeof cfg.phoneme_id_map !== 'object') problems.push('Missing phoneme_id_map.');
  return problems;
}

/** Minutes of audio from a list of clip durations (seconds). */
export function totalMinutes(durations) {
  return durations.reduce((s, d) => s + d, 0) / 60;
}
