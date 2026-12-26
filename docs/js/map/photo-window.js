/**
 * Keeps a small moving window of decoded photos in memory and releases the others,
 * including those that finish loading after they stopped being needed.
 */

/**
 * @param {Object} loader
 * @param {(file: string) => Promise<string>} loader.loadPhoto
 * @param {(file: string) => void} loader.releasePhoto
 * @returns {{ keep: (files: string[]) => void, get: (file: string) => Promise<string> }}
 */
export function createPhotoWindow({ loadPhoto, releasePhoto }) {
  const entries = new Map();

  function forget(file) {
    entries.delete(file);
    releasePhoto(file);
  }

  function startLoading(file) {
    const entry = { url: loadPhoto(file), isWanted: true, isLoaded: false };
    entries.set(file, entry);
    entry.url.then(
      () => {
        entry.isLoaded = true;
        if (!entry.isWanted) {
          forget(file);
        }
      },
      () => entries.delete(file),
    );
  }

  return {
    /** Loads the given files if needed and releases every other one. */
    keep(files) {
      for (const [file, entry] of [...entries]) {
        entry.isWanted = files.includes(file);
        if (!entry.isWanted && entry.isLoaded) {
          forget(file);
        }
      }
      files.filter((file) => !entries.has(file)).forEach(startLoading);
    },

    /**
     * Gives the object URL of a kept photo.
     * @throws {Error} When the photo is outside the window. Rejects when it cannot be loaded.
     */
    get(file) {
      const entry = entries.get(file);
      if (entry === undefined) {
        throw new Error('Photo requested outside of the window');
      }
      return entry.url;
    },
  };
}
