const test = require('node:test');
const assert = require('node:assert/strict');
const { serverOrigin, chooseRelease, resolveWindowBounds } = require('../app/config.cjs');

const bundled = { version: '1.0.0', notes: 'First release' };

test('normalizes a Jellyfin HTTPS URL without keeping query strings or credentials', () => {
  assert.equal(serverOrigin('  https://media.example.com:8443/web/index.html  '), 'https://media.example.com:8443');
  assert.equal(serverOrigin('https://user:secret@media.example.com'), null);
  assert.equal(serverOrigin('https://media.example.com/?api_key=secret'), null);
  assert.equal(serverOrigin('http://media.example.com'), null);
  assert.equal(serverOrigin('file:///etc/passwd'), null);
});

test('accepts a pasted hostname and keeps a Jellyfin base path', () => {
  assert.equal(serverOrigin('media.example.com/jellyfin/web/index.html'), 'https://media.example.com/jellyfin');
  assert.equal(serverOrigin('https://media.example.com/jellyfin/'), 'https://media.example.com/jellyfin');
});

test('shows only newer stable releases and compares version numbers numerically', () => {
  assert.deepEqual(chooseRelease(bundled, { tag_name: 'v1.10.0', body: 'New' }, '1.2.0'), {
    version: '1.10.0', notes: 'New', online: true
  });
  assert.equal(chooseRelease(bundled, { tag_name: 'v1.1.0-rc.1', body: 'RC' }, '1.0.0'), null);
  assert.equal(chooseRelease(bundled, { tag_name: 'v1.0.0', body: 'Old' }, '1.0.0'), null);
  assert.equal(chooseRelease(bundled, { tag_name: 'v1.1.0', body: 'Seen' }, '1.1.0'), null);
  assert.equal(chooseRelease(bundled, { tag_name: 'v1.2.0', prerelease: true }, '1.0.0'), null);
  assert.equal(chooseRelease(bundled, { tag_name: 'v1.2.0', draft: true }, '1.0.0'), null);
});

test('falls back to the installed release notes when GitHub is unavailable or older', () => {
  assert.deepEqual(chooseRelease(bundled, null), { ...bundled, online: false });
  assert.deepEqual(chooseRelease(bundled, { tag_name: 'v0.9.9', body: 'Old' }), { ...bundled, online: false });
  assert.deepEqual(chooseRelease(bundled, { tag_name: 'v1.0.0', body: 'Same' }), { ...bundled, online: false });
  assert.equal(chooseRelease(bundled, null, '1.0.0'), null);
});

test('uses a larger default window clamped to the primary work area when no state is saved', () => {
  const hd = { x: 0, y: 0, width: 1920, height: 1040 };
  const small = { x: 0, y: 0, width: 1366, height: 728 };
  assert.deepEqual(resolveWindowBounds(null, [hd], hd), { width: 1440, height: 900, maximized: false });
  assert.deepEqual(resolveWindowBounds(undefined, [small], small), { width: 1366, height: 728, maximized: false });
  assert.deepEqual(resolveWindowBounds({ width: 200, height: 100 }, [hd], hd), { width: 1440, height: 900, maximized: false });
});

test('restores saved position, size, and maximized state when visible on a connected display', () => {
  const primary = { x: 0, y: 0, width: 1920, height: 1040 };
  const secondary = { x: 1920, y: 0, width: 1920, height: 1040 };
  assert.deepEqual(
    resolveWindowBounds({ x: 2040, y: 80, width: 1500, height: 920, maximized: true }, [primary, secondary], primary),
    { x: 2040, y: 80, width: 1500, height: 920, maximized: true }
  );
  // If the secondary monitor was unplugged, fall back cleanly to the primary display while keeping size & maximized state.
  assert.deepEqual(
    resolveWindowBounds({ x: 2040, y: 80, width: 1500, height: 920, maximized: true }, [primary], primary),
    { width: 1500, height: 920, maximized: true }
  );
});

