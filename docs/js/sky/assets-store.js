/**
 * Keeps what the sky computes from a content, for the replays: seconds of work on a phone.
 * Only plain data is kept. Everything tied to a drawing context is built again at each pass.
 */

/**
 * @param {Object} options
 * @param {() => Promise<object>} options.loadCatalog Downloads the star catalog.
 * @param {(options: { catalog: object, content: object }) => Promise<object>} options.createAssets
 * @returns {{ get: (content: object) => Promise<object> }} `get` gives the assets of a content,
 *   computed once. It rejects when the catalog cannot be loaded, and the next call tries again.
 */
export function createAssetsStore({ loadCatalog, createAssets }) {
  const keptAssets = new WeakMap();

  async function compute(content) {
    try {
      return await createAssets({ catalog: await loadCatalog(), content });
    } catch (error) {
      keptAssets.delete(content);
      throw error;
    }
  }

  return {
    get(content) {
      if (!keptAssets.has(content)) {
        keptAssets.set(content, compute(content));
      }
      return keptAssets.get(content);
    },
  };
}
