const test = require('node:test');
const assert = require('node:assert/strict');
const { parseInline, parseReleaseNotes } = require('../app/notes.cjs');

test('parses headings, bullet styles, inline bold, and inline code', () => {
  const input = [
    '### Added',
    '- **Rion Cinema Theme** with rounded posters and `Alt` menu bar',
    '• Custom **What’s New** release sheet',
    '',
    '### Fixed',
    '1. Saved server address formatting',
    'Plain summary line'
  ].join('\n');

  assert.deepEqual(parseReleaseNotes(input), [
    { type: 'heading', text: 'Added' },
    {
      type: 'item',
      spans: [
        { text: 'Rion Cinema Theme', style: 'bold' },
        { text: ' with rounded posters and ', style: 'plain' },
        { text: 'Alt', style: 'code' },
        { text: ' menu bar', style: 'plain' }
      ]
    },
    {
      type: 'item',
      spans: [
        { text: 'Custom ', style: 'plain' },
        { text: 'What’s New', style: 'bold' },
        { text: ' release sheet', style: 'plain' }
      ]
    },
    { type: 'heading', text: 'Fixed' },
    {
      type: 'item',
      spans: [{ text: 'Saved server address formatting', style: 'plain' }]
    },
    {
      type: 'paragraph',
      spans: [{ text: 'Plain summary line', style: 'plain' }]
    }
  ]);
});

test('skips fenced code blocks such as checksum blocks and handles non-strings', () => {
  const input = [
    '### Highlights',
    '- Cleaner layout',
    '### Checksums',
    '```text',
    'abc123  Rion-Player.exe',
    '```'
  ].join('\n');

  assert.deepEqual(parseReleaseNotes(input), [
    { type: 'heading', text: 'Highlights' },
    { type: 'item', spans: [{ text: 'Cleaner layout', style: 'plain' }] }
  ]);
  assert.deepEqual(parseReleaseNotes(null), []);
  assert.deepEqual(parseInline('plain text'), [{ text: 'plain text', style: 'plain' }]);
});
