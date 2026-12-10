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

module.exports = { serverOrigin, chooseRelease };
