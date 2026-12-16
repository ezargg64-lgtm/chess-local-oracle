// Smoke test: load the extracted engine in Node and run a UCI search.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '../web/stockfish-engine.js'), 'utf8');

const sandbox = {
  console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  TextDecoder, TextEncoder,
  WebAssembly,
  performance,
  URL,
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  process,
  require,
  __dirname: __dirname,
};
sandbox.globalThis = sandbox;

vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: 'stockfish-engine.js' });

const engine = sandbox.STOCKFISH();
const out = [];

const kill = setTimeout(() => {
  console.log('TIMEOUT: no bestmove. Last lines:\n' + out.slice(-15).join('\n'));
  process.exit(2);
}, 30000);

engine.onmessage = (line) => {
  out.push(line);
  if (/^bestmove/.test(line)) {
    clearTimeout(kill);
    console.log('=== engine output (last 15) ===');
    console.log(out.slice(-15).join('\n'));
    process.exit(0);
  }
};

engine.postMessage('uci');
engine.postMessage('setoption name Skill Level value 20');
engine.postMessage('position startpos moves e2e4 e7e5 g1f3');
engine.postMessage('go depth 10');
