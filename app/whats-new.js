const badge = document.querySelector('#badge');
const badgeText = document.querySelector('#badge-text');
const title = document.querySelector('#title');
const subtitle = document.querySelector('#subtitle');
const notesHost = document.querySelector('#notes');
const progressPanel = document.querySelector('#progress-panel');
const progressLabel = document.querySelector('#progress-label');
const progressPct = document.querySelector('#progress-pct');
const progressTrack = document.querySelector('#progress-track');
const progressFill = document.querySelector('#progress-fill');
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

let mode = 'close';
let releaseVersion = '';

function applyUpdateState(state) {
  if (!state) return;

  if (state.status === 'downloading') {
    const pct = Math.max(0, Math.min(100, Math.round(state.percent || 0)));
    progressPanel.hidden = false;
    progressLabel.textContent = 'Downloading update in the background';
    progressPct.textContent = pct + '%';
    progressTrack.setAttribute('aria-valuenow', String(pct));
    progressFill.style.width = pct + '%';
    badge.classList.add('is-update');
    badgeText.textContent = 'Downloading · v' + releaseVersion;
    subtitle.textContent = 'It will install automatically when you quit, or wait to restart now';
    laterBtn.hidden = false;
    primaryBtn.disabled = true;
    primaryBtn.textContent = 'Downloading ' + pct + '%';
    mode = 'close';
  } else if (state.status === 'ready') {
    progressPanel.hidden = false;
    progressLabel.textContent = 'Update downloaded and verified';
    progressPct.textContent = '100%';
    progressTrack.setAttribute('aria-valuenow', '100');
    progressFill.style.width = '100%';
    badge.classList.add('is-update');
    badgeText.textContent = 'Ready to install · v' + releaseVersion;
    subtitle.textContent = 'Restart Rion Player now or close it later to finish updating';
    laterBtn.hidden = false;
    primaryBtn.disabled = false;
    primaryBtn.textContent = 'Restart and install';
    mode = 'install';
    primaryBtn.focus();
  } else if (state.status === 'error') {
    progressPanel.hidden = true;
    badge.classList.add('is-update');
    badgeText.textContent = 'Update available · v' + releaseVersion;
    subtitle.textContent = 'Automatic download could not finish — download it from GitHub instead';
    laterBtn.hidden = false;
    primaryBtn.disabled = false;
    primaryBtn.textContent = 'Download update';
    mode = 'open';
  }
}

window.rionNews.data().then(release => {
  if (!release) return;
  releaseVersion = release.version;
  const isOnline = Boolean(release.online);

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
  primaryBtn.disabled = false;
  primaryBtn.textContent = isOnline ? 'Download update' : 'Continue';
  mode = isOnline ? 'open' : 'close';

  renderBlocks(release.blocks || []);
  if (release.updateState) applyUpdateState(release.updateState);
  if (!primaryBtn.disabled) primaryBtn.focus();
  else laterBtn.focus();
});

window.rionNews.onState(applyUpdateState);

githubBtn.addEventListener('click', () => {
  void window.rionNews.action('open');
});

laterBtn.addEventListener('click', () => {
  void window.rionNews.action('close');
});

primaryBtn.addEventListener('click', () => {
  void window.rionNews.action(mode);
});

window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    void window.rionNews.action('close');
  }
});
