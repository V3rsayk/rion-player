function serverOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return null;

  const input = value.trim();
  try {
    const url = new URL(input.includes('://') ? input : 'https://' + input);
    if (url.protocol !== 'https:' || url.username || url.password || url.search) return null;

    const basePath = url.pathname.replace(/\/+$/, '').replace(/\/web(?:\/index\.html)?$/, '');
    return url.origin + basePath;
  } catch {
    return null;
  }
}

function versionParts(version) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return null;
  const parts = version.split('.').map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

function isNewer(version, previous) {
  const next = versionParts(version);
  const known = versionParts(previous);
  if (!next) return false;
  if (!known) return true;
  const difference = next.findIndex((part, index) => part !== known[index]);
  return difference !== -1 && next[difference] > known[difference];
}

function chooseRelease(bundled, github, lastSeen) {
  const remoteVersion = typeof github?.tag_name === 'string' ? github.tag_name.slice(1) : '';
  const isStableRelease = github?.tag_name === 'v' + remoteVersion && !github.draft && !github.prerelease;
  const release = isStableRelease && isNewer(remoteVersion, bundled.version)
    ? { version: remoteVersion, notes: typeof github.body === 'string' ? github.body : '', online: true }
    : { ...bundled, online: false };

  return isNewer(release.version, lastSeen) ? release : null;
}

const DEFAULT_WINDOW = { width: 1440, height: 900 };
const MIN_WINDOW = { width: 620, height: 460 };

function overlapLength(aStart, aSize, bStart, bSize) {
  return Math.max(0, Math.min(aStart + aSize, bStart + bSize) - Math.max(aStart, bStart));
}

function isVisibleOnDisplays(rect, displays) {
  const minVisible = 80;
  return displays.some(area =>
    area && Number.isFinite(area.x) && Number.isFinite(area.y) && Number.isFinite(area.width) && Number.isFinite(area.height)
    && overlapLength(rect.x, rect.width, area.x, area.width) >= minVisible
    && overlapLength(rect.y, rect.height, area.y, area.height) >= minVisible
  );
}

function clampSize(width, height, workArea) {
  const maxWidth = workArea && Number.isFinite(workArea.width) ? Math.max(MIN_WINDOW.width, Math.round(workArea.width)) : width;
  const maxHeight = workArea && Number.isFinite(workArea.height) ? Math.max(MIN_WINDOW.height, Math.round(workArea.height)) : height;
  return {
    width: Math.max(MIN_WINDOW.width, Math.min(Math.round(width), maxWidth)),
    height: Math.max(MIN_WINDOW.height, Math.min(Math.round(height), maxHeight))
  };
}

function resolveWindowBounds(saved, displays = [], primaryWorkArea = null) {
  const hasSavedSize = saved && typeof saved === 'object'
    && Number.isFinite(saved.width) && Number.isFinite(saved.height)
    && saved.width >= MIN_WINDOW.width && saved.height >= MIN_WINDOW.height;

  if (!hasSavedSize) {
    return {
      ...clampSize(DEFAULT_WINDOW.width, DEFAULT_WINDOW.height, primaryWorkArea),
      maximized: false
    };
  }

  const maximized = Boolean(saved.maximized);
  const hasCoords = Number.isFinite(saved.x) && Number.isFinite(saved.y);
  if (hasCoords) {
    const candidate = {
      x: Math.round(saved.x),
      y: Math.round(saved.y),
      width: Math.round(saved.width),
      height: Math.round(saved.height)
    };
    if (!displays.length || isVisibleOnDisplays(candidate, displays)) {
      return { ...candidate, maximized };
    }
  }

  return {
    ...clampSize(saved.width, saved.height, primaryWorkArea),
    maximized
  };
}

module.exports = { serverOrigin, chooseRelease, resolveWindowBounds, DEFAULT_WINDOW, MIN_WINDOW };
