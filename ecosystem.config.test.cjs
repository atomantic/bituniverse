const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { apps, PORTS } = require('./ecosystem.config.cjs');

test('PM2 launches the installed Vite CLI with portable Node, not an npm wrapper', () => {
  const ui = apps.find(app => app.name === 'bituniverse-ui');
  assert.equal(ui.interpreter, 'node');
  assert.equal(ui.cwd, path.join(__dirname, 'client'));
  assert.equal(ui.script, 'node_modules/vite/bin/vite.js');
  assert.equal(ui.args, `--host --port ${PORTS.UI} --strictPort`);
  assert.equal(PORTS.UI, 3218);
  assert.deepEqual(ui.env, { NODE_ENV: 'development', PORT: PORTS.UI });
  assert.equal(ui.watch, false); // Vite owns HMR.
});

test('PM2 waits longer than the server drain limit before SIGKILL', () => {
  const server = apps.find(app => app.name === 'bituniverse-server');
  assert.ok(server.kill_timeout > 5000, `kill_timeout ${server.kill_timeout} must exceed the 5 s drain`);
});
