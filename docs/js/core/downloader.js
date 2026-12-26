/**
 * Downloads over a phone network: a request that hangs is given up, a slow one never is, and a
 * file worth insisting on is asked for again after a failure.
 */

/** Longest silence of the network, in milliseconds, before a download counts as lost. */
const STALL_LIMIT_MS = 15_000;
/**
 * One more attempt follows each pause: five in all, over an outage of about 20 seconds. If every
 * attempt hangs instead of failing, the last one is given up after 95 seconds.
 */
const RETRY_PAUSES_MS = Object.freeze([1000, 3000, 6000, 10_000]);

function joinChunks(chunks) {
  const totalLength = chunks.reduce((length, chunk) => length + chunk.length, 0);
  const bytes = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/**
 * @param {Object} options
 * @param {typeof fetch} options.fetchImpl
 * @param {(durationMs: number) => Promise<unknown>} options.pause Waits before another attempt.
 * @returns {{
 *   download: (url: URL, options?: RequestInit) => Promise<Uint8Array>,
 *   downloadInsisting: (url: URL) => Promise<Uint8Array>,
 * }}
 */
export function createDownloader({ fetchImpl, pause }) {
  /** One per download under way. Each gives its download a new delay. */
  const stallTimerRestarts = new Set();

  /**
   * Files wait for one another on the same connection: bytes received for any of them show
   * that the network is alive for all.
   */
  function noteNetworkActivity() {
    stallTimerRestarts.forEach((restart) => restart());
  }

  async function readBody(response) {
    const reader = response.body.getReader();
    const chunks = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return joinChunks(chunks);
      }
      noteNetworkActivity();
      chunks.push(value);
    }
  }

  /**
   * Downloads a file once.
   * @throws {Error} When the network fails or goes silent, or the server refuses the file.
   */
  async function download(url, options) {
    // AbortSignal.timeout() is missing from iOS 15, and could not be given a new delay.
    const abortController = new AbortController();
    let stallTimer;
    const restartStallTimer = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => abortController.abort(), STALL_LIMIT_MS);
    };
    stallTimerRestarts.add(restartStallTimer);
    restartStallTimer();
    try {
      const response = await fetchImpl(url, { ...options, signal: abortController.signal });
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }
      noteNetworkActivity();
      return await readBody(response);
    } finally {
      stallTimerRestarts.delete(restartStallTimer);
      clearTimeout(stallTimer);
    }
  }

  /**
   * Downloads a file, trying again after a failure, whatever its kind.
   * @throws {Error} The failure of the last attempt.
   */
  async function downloadInsisting(url) {
    for (const pauseMs of RETRY_PAUSES_MS) {
      try {
        return await download(url);
      } catch {
        await pause(pauseMs);
      }
    }
    return download(url);
  }

  return { download, downloadInsisting };
}
