// Lee y prepara la malla en un hilo aparte para no congelar la ventana con modelos pesados.
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

if (!isMainThread && workerData?.meshFile) {
  const { readMesh } = require('./mesh');
  readMesh(workerData.meshFile).then(
    (pos) => parentPort.postMessage({ pos }, [pos.buffer]),
    (err) => parentPort.postMessage({ error: String(err?.message ?? err) }),
  );
}

function readMeshOffThread(file) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: { meshFile: file } });
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      worker.terminate().catch(() => {});
      fn(value);
    };
    worker.once('message', (msg) => (msg.error ? finish(reject, new Error(msg.error)) : finish(resolve, msg.pos)));
    worker.once('error', () => finish(reject, new Error('malla ilegible')));
    worker.once('exit', () => finish(reject, new Error('malla ilegible')));
  });
}

module.exports = { readMeshOffThread };
