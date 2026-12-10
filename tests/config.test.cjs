const test = require('node:test');
const assert = require('node:assert/strict');
const { serverOrigin, chooseRelease } = require('../app/config.cjs');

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

