function parseInline(text) {
  const spans = [];
  const pattern = /\*\*([^*\n]+)\*\*|`([^`\n]+)`/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      spans.push({ text: text.slice(lastIndex, match.index), style: 'plain' });
    }
    if (match[1] !== undefined) {
      spans.push({ text: match[1], style: 'bold' });
    } else if (match[2] !== undefined) {
      spans.push({ text: match[2], style: 'code' });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    spans.push({ text: text.slice(lastIndex), style: 'plain' });
  }
  return spans.length ? spans : [{ text, style: 'plain' }];
}

function parseReleaseNotes(raw) {
  if (typeof raw !== 'string') return [];
  const blocks = [];
  const lines = raw.replace(/\r\n?/g, '\n').slice(0, 4000).split('\n');
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !trimmed) continue;

    const heading = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (heading) {
      blocks.push({ type: 'heading', text: heading[1].trim() });
      continue;
    }

    const bullet = trimmed.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
    if (bullet) {
      blocks.push({ type: 'item', spans: parseInline(bullet[1].trim()) });
      continue;
    }

    blocks.push({ type: 'paragraph', spans: parseInline(trimmed) });
  }

  return blocks.filter((block, index) =>
    block.type !== 'heading' || (blocks[index + 1] && blocks[index + 1].type !== 'heading')
  );
}

module.exports = { parseInline, parseReleaseNotes };
