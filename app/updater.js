const RING_CIRCUMFERENCE = 251.33;

const emblem = document.getElementById('emblem');
const ringFill = document.getElementById('ring-fill');
const currentVersionEl = document.getElementById('current-version');
const nextVersionEl = document.getElementById('next-version');
const headingEl = document.getElementById('heading');
const progressEl = document.querySelector('.progress');
const progressTrack = document.getElementById('progress-track');
const progressFill = document.getElementById('progress-fill');
const statusText = document.getElementById('status-text');
const metricsText = document.getElementById('metrics-text');

function formatMegabytes(bytes) {
  return Math.max(0, Math.round(bytes / (1024 * 1024))) + ' MB';
}

function render(state) {
  if (!state) return;
  const versionPill = document.getElementById('version-pill');
  const arrow = versionPill.querySelector('.arrow');
  const footnote = document.querySelector('.footnote');

  if (state.status === 'starting') {
    currentVersionEl.textContent = state.currentVersion ? 'v' + state.currentVersion : '';
    nextVersionEl.textContent = '';
    arrow.hidden = true;
    headingEl.textContent = 'Opening Rion Player';
    statusText.textContent = state.updated ? 'Update complete' : 'Connecting to server';
    metricsText.textContent = '';
    footnote.textContent = state.updated ? 'Starting the new version' : 'Loading your library';
    emblem.classList.add('is-installing');
    progressEl.classList.add('is-installing');
    progressTrack.setAttribute('aria-valuenow', '100');
    return;
  }

  arrow.hidden = false;
  footnote.textContent = 'Rion Player will reopen automatically';
  if (state.currentVersion) currentVersionEl.textContent = 'v' + state.currentVersion;
  if (state.nextVersion) nextVersionEl.textContent = 'v' + state.nextVersion;

  if (state.status === 'installing') {
    headingEl.textContent = 'Installing update';
    statusText.textContent = 'Applying new version';
    metricsText.textContent = '100%';
    emblem.classList.add('is-installing');
    progressEl.classList.add('is-installing');
    progressTrack.setAttribute('aria-valuenow', '100');
    return;
  }

  emblem.classList.remove('is-installing');
  progressEl.classList.remove('is-installing');
  const pct = Math.max(0, Math.min(100, Math.round(state.percent || 0)));
  headingEl.textContent = 'Updating Rion Player';
  statusText.textContent = pct === 0 ? 'Preparing download' : 'Downloading update';
  progressFill.style.width = pct + '%';
  progressTrack.setAttribute('aria-valuenow', String(pct));
  ringFill.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - pct / 100));

  if (state.total > 0) {
    metricsText.textContent = pct + '% · ' + formatMegabytes(state.transferred || 0) + ' / ' + formatMegabytes(state.total);
  } else {
    metricsText.textContent = pct + '%';
  }
}

async function init() {
  const initial = await window.rionUpdater.load();
  render(initial);
  window.rionUpdater.onState(render);
}

void init();
