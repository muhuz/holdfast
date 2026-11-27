'use strict';
// Worker thread: plays matches on request so evaluation runs on every CPU core.
const { parentPort } = require('worker_threads');
const { match } = require('./match');

parentPort.on('message', async ({ id, setup, A, B, seeds }) => {
  try {
    const r = await match(setup, A, B, seeds);
    parentPort.postMessage({ id, r });
  } catch (e) {
    parentPort.postMessage({ id, error: String(e && e.stack || e) });
  }
});
