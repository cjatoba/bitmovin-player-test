import { showSupportedDRMs } from "./scripts/drm.js";
import { updateUrlWithParams } from "./scripts/url.js";
import { loadMedia } from "./scripts/player.js";
import { initializeLogs } from "./scripts/logs.js";
import {
  getRequestedVersion,
  setupVersionSelector,
  loadPlayerScript,
  showLoadedVersion,
  showVersionError,
  resolveVersion,
  VERSION_PARAM
} from "./scripts/version.js";

const FIELD_IDS = [
  'bitmovin-key', 'dash-url', 'hls-url',
  'widevine-la-url', 'playready-la-url',
  'fairplay-la-url', 'fairplay-cert-url'
];

// Wait for DOM and Bitmovin to be ready
document.addEventListener('DOMContentLoaded', async () => {
  console.log('DOM loaded, initializing...');
  
  // Initialize logs system
  const logManager = initializeLogs();
  console.log('Logs initialized');

  // Player version: list available versions and load the chosen one
  const requestedVersion = getRequestedVersion();
  console.log(`Requested Bitmovin Player version: ${requestedVersion}`);

  const versionListPromise = setupVersionSelector(requestedVersion, (params) => {
    // Keep the values typed in the form when the page reloads
    FIELD_IDS.forEach(id => {
      const value = document.getElementById(id).value;
      if (value) params.set(id, value);
      else params.delete(id);
    });
  });

  // Resolve "latest" / "8" to the exact version from the list (avoids stale CDN cache).
  // If the list could not be fetched, the CDN resolves the range itself ("@8", "@latest").
  const versionToLoad = resolveVersion(requestedVersion, (await versionListPromise) || {});

  try {
    const src = await loadPlayerScript(versionToLoad);
    console.log(`Bitmovin Player script loaded from ${src}`);
  } catch (error) {
    console.error('Bitmovin player failed to load:', error);
    showVersionError(`Failed to load version "${requestedVersion}".`);
    const drmElement = document.getElementById('drmElement');
    if (drmElement) {
      drmElement.textContent = 'Error: Bitmovin player failed to load';
    }
    return;
  }

  if (!window.bitmovin) {
    console.error('Bitmovin player failed to load');
    showVersionError(`Failed to load version "${requestedVersion}".`);
    return;
  }

  showLoadedVersion(requestedVersion, versionToLoad);
  console.log('Bitmovin player loaded successfully');

  // Initialize DRM detection
  console.log('Starting DRM detection...');
  showSupportedDRMs().catch(console.error);

  const loadMediaButton = document.getElementById("load-media-button");
  console.log('Setting up load media button...');

  loadMediaButton.onclick = () => {
    console.log('Load media button clicked');
    const bitmovinKey = document.getElementById("bitmovin-key").value;
    const dashUrl = document.getElementById("dash-url").value;
    const hlsUrl = document.getElementById("hls-url").value;
    const widevineLaUrl = document.getElementById("widevine-la-url").value;
    const playreadyLaUrl = document.getElementById("playready-la-url").value;
    const fairplayLaUrl = document.getElementById("fairplay-la-url").value;
    const fairplayCertUrl = document.getElementById("fairplay-cert-url").value;

    updateUrlWithParams({
      [VERSION_PARAM]: document.getElementById('player-version').value,
      'bitmovin-key': bitmovinKey,
      'dash-url': dashUrl,
      'hls-url': hlsUrl,
      'widevine-la-url': widevineLaUrl,
      'playready-la-url': playreadyLaUrl,
      'fairplay-la-url': fairplayLaUrl,
      'fairplay-cert-url': fairplayCertUrl
    });

    loadMedia({
      bitmovinKey,
      dashUrl,
      hlsUrl,
      widevineLaUrl,
      playreadyLaUrl,
      fairplayLaUrl,
      fairplayCertUrl
    }).catch(error => {
      console.error("Error loading media:", error);
      if (logManager) {
        logManager.logPlayerError(error);
      }
    }).finally(() => {
      const loadingMessageElement = document.getElementById("loading-message");

      if (loadingMessageElement) {
        loadingMessageElement.style.display = "none";
      }
    });
  };
});
