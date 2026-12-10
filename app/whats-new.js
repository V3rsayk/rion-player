const badge = document.querySelector('#badge');
const badgeText = document.querySelector('#badge-text');
const title = document.querySelector('#title');
const subtitle = document.querySelector('#subtitle');
const notesHost = document.querySelector('#notes');
const githubBtn = document.querySelector('#github-btn');
const laterBtn = document.querySelector('#later-btn');
const primaryBtn = document.querySelector('#primary-btn');

function appendSpans(target, spans) {
  for (const span of spans) {
    if (span.style === 'bold') {
      const el = document.createElement('strong');
      el.textContent = span.text;
      target.appendChild(el);
    } else if (span.style === 'code') {
      const el = document.createElement('code');
      el.textContent = span.text;
      target.appendChild(el);
    } else {
      target.appendChild(document.createTextNode(span.text));
    }
  }
}

function renderBlocks(blocks) {
  notesHost.textContent = '';
  let list = null;

  if (!blocks.length) {
    const empty = document.createElement('p');
    empty.className = 'note-paragraph';
    empty.textContent = 'Read the full release notes on GitHub.';
    notesHost.appendChild(empty);
    return;
  }

  for (const block of blocks) {
    if (block.type === 'item') {
      if (!list) {
        list = document.createElement('ul');
        list.className = 'notes-list';
        notesHost.appendChild(list);
      }
      const li = document.createElement('li');
      li.className = 'note-item';
      const bullet = document.createElement('span');
      bullet.className = 'note-bullet';
      bullet.setAttribute('aria-hidden', 'true');
      const copy = document.createElement('span');
      appendSpans(copy, block.spans);
      li.append(bullet, copy);
      list.appendChild(li);
      continue;
    }

    list = null;
    if (block.type === 'heading') {
      const h2 = document.createElement('h2');
      h2.className = 'section-heading';
      h2.textContent = block.text;
      notesHost.appendChild(h2);
    } else {
      const p = document.createElement('p');
      p.className = 'note-paragraph';
      appendSpans(p, block.spans);
      notesHost.appendChild(p);
    }
  }
}

let isOnline = false;

window.rionNews.data().then(release => {
  if (!release) return;
  isOnline = Boolean(release.online);

  badge.classList.toggle('is-update', isOnline);
  badgeText.textContent = isOnline
    ? 'Update available · v' + release.version
    : 'Installed · v' + release.version;
  title.textContent = isOnline
    ? 'Rion Player ' + release.version
    : 'What’s new in ' + release.version;
  subtitle.textContent = isOnline
    ? 'A newer version is ready to download from GitHub'
    : 'Highlights from this release';

  laterBtn.hidden = !isOnline;
  primaryBtn.textContent = isOnline ? 'Download update' : 'Continue';

  renderBlocks(release.blocks || []);
  primaryBtn.focus();
});

githubBtn.addEventListener('click', () => {
  void window.rionNews.action('open');
});

laterBtn.addEventListener('click', () => {
  void window.rionNews.action('close');
});

primaryBtn.addEventListener('click', () => {
  void window.rionNews.action(isOnline ? 'open' : 'close');
});

window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    void window.rionNews.action('close');
  }
});
