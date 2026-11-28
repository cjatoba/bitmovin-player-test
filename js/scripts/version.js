const PACKAGE_NAME = 'bitmovin-player';
const CDN_BASE = `https://cdn.jsdelivr.net/npm/${PACKAGE_NAME}`;
const JSDELIVR_API = `https://data.jsdelivr.com/v1/packages/npm/${PACKAGE_NAME}`;
const NPM_REGISTRY = `https://registry.npmjs.org/${PACKAGE_NAME}`;
const FETCH_TIMEOUT_MS = 8000;

export const LATEST = 'latest';
export const VERSION_PARAM = 'player-version';

/**
 * Lê a versão escolhida na URL (?player-version=...). Padrão: "latest".
 */
export function getRequestedVersion() {
  const params = new URLSearchParams(window.location.search);
  const value = (params.get(VERSION_PARAM) || '').trim();
  if (!value || value === LATEST) return LATEST;
  if (!isValidVersion(value)) {
    console.warn(`Invalid player version "${value}" in URL, using latest.`);
    return LATEST;
  }
  return value;
}

/**
 * Aceita apenas números de versão (ex.: 8, 8.286, 8.286.0, 8.285.0-beta.0),
 * para que a URL não possa apontar para outro pacote ou arquivo.
 */
export function isValidVersion(value) {
  return /^\d+(\.\d+){0,2}(-[0-9A-Za-z.]+)?$/.test(value);
}

function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  return fetch(url, { signal: controller.signal })
    .then(response => {
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return response.json();
    })
    .finally(() => clearTimeout(timer));
}

function isStable(version) {
  return /^\d+\.\d+\.\d+$/.test(version);
}

function compareVersionsDesc(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pb[i] - pa[i];
  }
  return 0;
}

/**
 * Busca a lista de versões publicadas e a tag "latest".
 * Usa a API do jsDelivr e, se falhar, o registro do npm.
 * Retorna { latest: string|null, versions: string[] } (apenas versões estáveis, da mais nova para a mais antiga).
 */
export async function fetchAvailableVersions() {
  let latest = null;
  let versions = [];

  try {
    const data = await fetchJson(JSDELIVR_API);
    latest = data?.tags?.latest || null;
    versions = (data?.versions || []).map(v => (typeof v === 'string' ? v : v?.version)).filter(Boolean);
  } catch (jsdelivrError) {
    console.warn(`Could not fetch versions from jsDelivr (${jsdelivrError.message}), trying npm registry...`);
    const data = await fetchJson(NPM_REGISTRY);
    latest = data?.['dist-tags']?.latest || null;
    versions = Object.keys(data?.versions || {});
  }

  const stable = [...new Set(versions.filter(isStable))].sort(compareVersionsDesc);
  if (!latest && stable.length) latest = stable[0];

  return { latest, versions: stable };
}

/**
 * Carrega o script do player para a versão informada (exata ou "latest").
 */
export function loadPlayerScript(version) {
  const specifier = version && version !== LATEST ? version : LATEST;
  const src = `${CDN_BASE}@${specifier}/bitmovinplayer.js`;

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve(src);
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

/**
 * Versão informada pelo próprio player depois de carregado, se disponível.
 */
export function getLoadedPlayerVersion() {
  const player = window.bitmovin?.player;
  return player?.Player?.version || player?.version || null;
}

function setVersionInfo(text, state = '') {
  const info = document.getElementById('player-version-info');
  if (!info) return;
  info.textContent = text;
  info.dataset.state = state;
}

/**
 * Preenche o <select> de versões. Ao trocar a versão, a página é recarregada
 * com o parâmetro na URL, pois só é possível ter uma versão do player por página.
 */
export async function setupVersionSelector(requestedVersion, onBeforeReload) {
  const select = document.getElementById('player-version');
  if (!select) return;

  select.innerHTML = '';
  const latestOption = new Option('Latest (checking...)', LATEST);
  select.appendChild(latestOption);

  if (requestedVersion !== LATEST) {
    select.appendChild(new Option(requestedVersion, requestedVersion));
  }
  select.value = requestedVersion;

  select.addEventListener('change', () => {
    const params = new URLSearchParams(window.location.search);
    if (typeof onBeforeReload === 'function') {
      onBeforeReload(params);
    }
    params.set(VERSION_PARAM, select.value);
    window.location.search = params.toString();
  });

  try {
    const { latest, versions } = await fetchAvailableVersions();
    latestOption.text = latest ? `Latest (${latest})` : 'Latest';

    // Recria as opções específicas agrupadas por versão principal
    while (select.options.length > 1) select.remove(1);

    const groups = new Map();
    versions.forEach(v => {
      const major = v.split('.')[0];
      if (!groups.has(major)) groups.set(major, []);
      groups.get(major).push(v);
    });

    groups.forEach((list, major) => {
      const group = document.createElement('optgroup');
      group.label = `Version ${major}`;
      list.forEach(v => group.appendChild(new Option(v, v)));
      select.appendChild(group);
    });

    if (requestedVersion !== LATEST && !versions.includes(requestedVersion)) {
      select.appendChild(new Option(`${requestedVersion} (not found)`, requestedVersion));
    }
    select.value = requestedVersion;

    console.log(`Bitmovin Player versions available: ${versions.length} (latest: ${latest || 'unknown'})`);
    return latest;
  } catch (error) {
    latestOption.text = 'Latest';
    console.error('Could not fetch Bitmovin Player versions:', error);
    setVersionInfo('Could not fetch the version list.', 'error');
    return null;
  }
}

export function showLoadedVersion(requestedVersion, loadedSpecifier) {
  const loaded = getLoadedPlayerVersion() || loadedSpecifier || requestedVersion;
  if (loaded === LATEST) {
    setVersionInfo('Loaded: latest (exact version unknown)', 'ok');
    return;
  }
  const suffix = requestedVersion === LATEST ? ' (latest)' : '';
  setVersionInfo(`Loaded: ${loaded}${suffix}`, 'ok');
}

export function showVersionError(message) {
  setVersionInfo(message, 'error');
}
