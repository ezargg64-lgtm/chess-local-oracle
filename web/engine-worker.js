// Stockfish engine worker. Loads the wasm2js engine and speaks UCI over postMessage.
importScripts('stockfish-engine.js');

let engine = null;
let ready = false;
const queue = [];

function boot() {
  engine = STOCKFISH();
  engine.onmessage = function (line) {
    if (!ready && /^uciok/.test(line)) {
      ready = true;
      self.postMessage({ type: 'ready' });
      while (queue.length) engine.postMessage(queue.shift());
    }
    self.postMessage({ type: 'line', line: line });
  };
  engine.postMessage('uci');
}

self.onmessage = function (e) {
  const msg = e.data || {};
  if (msg.type === 'init') {
    if (!engine) boot();
    return;
  }
  if (!engine) return;
  if (msg.type === 'cmd') {
    if (ready) engine.postMessage(msg.cmd);
    else queue.push(msg.cmd);
  } else if (msg.type === 'stop') {
    engine.postMessage('stop');
  }
};
