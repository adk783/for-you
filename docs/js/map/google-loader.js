/**
 * Loads the 3D library of the Google Maps JavaScript API.
 * Reference: https://developers.google.com/maps/documentation/javascript/load-maps-js-api
 */

const SCRIPT_URL = 'https://maps.googleapis.com/maps/api/js';
const LIBRARY_NAME = 'maps3d';
const READY_CALLBACK_NAME = 'onGoogleMapsReady';

function buildScriptUrl(apiKey) {
  const url = new URL(SCRIPT_URL);
  url.search = new URLSearchParams({
    key: apiKey,
    loading: 'async',
    libraries: LIBRARY_NAME,
    callback: READY_CALLBACK_NAME,
    language: 'en',
  }).toString();
  return url.href;
}

/** The page may load the API only once. Null until asked for, and again after a failure. */
let apiDownload = null;
/** Google says it once for the whole page: a map created later would wait for nothing. */
let keyRefusal = null;

function downloadApi(apiKey) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');

    window[READY_CALLBACK_NAME] = () => {
      delete window[READY_CALLBACK_NAME];
      resolve();
    };
    script.addEventListener('error', () => {
      apiDownload = null;
      script.remove();
      reject(new Error('Google Maps could not be downloaded'));
    });

    script.src = buildScriptUrl(apiKey);
    script.async = true;
    document.head.append(script);
  });
}

/**
 * Gives the 3D library of the API, which is downloaded once per page. A download that failed is
 * tried again by the next call.
 *
 * @param {Object} options
 * @param {string} options.apiKey
 * @param {number} options.timeoutMs Time allowed before giving up.
 * @param {(error: Error) => void} options.onKeyRejected Called when Google refuses the key,
 *   which can happen long after the library is ready. Only the latest caller is told.
 * @returns {Promise<Object>} The `maps3d` library.
 * @throws {Error} Rejects when the script fails, the key is refused, or the time is up.
 */
export async function loadMaps3dLibrary({ apiKey, timeoutMs, onKeyRejected }) {
  if (keyRefusal !== null) {
    throw keyRefusal;
  }
  apiDownload ??= downloadApi(apiKey);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Google Maps took too long')), timeoutMs);

    // Name imposed by Google: called whenever authentication fails.
    window.gm_authFailure = () => {
      keyRefusal = new Error('Google Maps refused the key');
      reject(keyRefusal);
      onKeyRejected(keyRefusal);
    };

    apiDownload
      .then(() => google.maps.importLibrary(LIBRARY_NAME))
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}
