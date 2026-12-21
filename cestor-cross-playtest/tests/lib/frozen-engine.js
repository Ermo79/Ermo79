/* Loads the frozen pre-correction engine (versions/experiment-019/js) into its own VM context, so that archived
   playtests (PT015B–PT019) can be reproduced exactly while the live engine enforces the corrected geography.
   The frozen code is never edited. */
const vm = require('vm'), fs = require('fs'), path = require('path');
let cached = null;
module.exports = function frozenCC() {
  if (cached) return cached;
  const ctx = vm.createContext({ console });
  const dir = path.join(__dirname, '..', '..', 'versions', 'experiment-019', 'js');
  for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: 'frozen/' + f });
  return (cached = ctx.CC);
};
