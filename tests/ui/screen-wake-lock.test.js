import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createScreenWakeLock } from '../../docs/js/ui/screen-wake-lock.js';

/** Stands for the navigator: counts the requests and keeps the locks it gave. */
function createFakeBrowser({ rejects = false } = {}) {
  const requestedTypes = [];
  const locks = [];
  return {
    requestedTypes,
    locks,
    wakeLock: {
      async request(type) {
        requestedTypes.push(type);
        if (rejects) {
          throw new DOMException('battery saver', 'NotAllowedError');
        }
        const lock = { released: false };
        locks.push(lock);
        return lock;
      },
    },
  };
}

/** Stands for the document: hiding it releases the locks, as a browser does. */
function createFakePage(locks = []) {
  let notifyVisibility = () => {};
  return {
    hidden: false,
    addEventListener(type, listener) {
      assert.equal(type, 'visibilitychange');
      notifyVisibility = listener;
    },
    setHidden(isHidden) {
      this.hidden = isHidden;
      if (isHidden) {
        locks.forEach((lock) => {
          lock.released = true;
        });
      }
      notifyVisibility();
    },
  };
}

function createWakeLock(browserOptions) {
  const browser = createFakeBrowser(browserOptions);
  const page = createFakePage(browser.locks);
  return { browser, page, wakeLock: createScreenWakeLock({ browser, page }) };
}

/** Lets the pending request settle. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('asks for nothing before it is started', async () => {
  const { browser, page } = createWakeLock();

  page.setHidden(true);
  page.setHidden(false);
  await settle();

  assert.deepEqual(browser.requestedTypes, []);
});

test('asks for the screen once started', async () => {
  const { browser, wakeLock } = createWakeLock();

  wakeLock.start();
  await settle();

  assert.deepEqual(browser.requestedTypes, ['screen']);
});

test('asks again when the page shows again, and not while it is hidden', async () => {
  const { browser, page, wakeLock } = createWakeLock();
  wakeLock.start();
  await settle();

  page.setHidden(true);
  await settle();
  assert.equal(browser.requestedTypes.length, 1);

  page.setHidden(false);
  await settle();
  assert.equal(browser.requestedTypes.length, 2);
});

test('started while hidden, it waits for the page to show', async () => {
  const { browser, page, wakeLock } = createWakeLock();
  page.setHidden(true);

  wakeLock.start();
  await settle();
  assert.equal(browser.requestedTypes.length, 0);

  page.setHidden(false);
  await settle();
  assert.equal(browser.requestedTypes.length, 1);
});

test('does not ask twice while a request is pending or a lock is held', async () => {
  const { browser, wakeLock } = createWakeLock();

  wakeLock.start();
  wakeLock.start();
  await settle();
  wakeLock.start();
  await settle();

  assert.equal(browser.requestedTypes.length, 1);
});

test('a refused request is ignored, and the next start tries again', async () => {
  const { browser, wakeLock } = createWakeLock({ rejects: true });

  wakeLock.start();
  await settle();
  wakeLock.start();
  await settle();

  assert.equal(browser.requestedTypes.length, 2);
});

test('does nothing on a browser without the API', async () => {
  const page = createFakePage();
  const wakeLock = createScreenWakeLock({ browser: {}, page });

  wakeLock.start();
  page.setHidden(true);
  page.setHidden(false);
  await settle();
});
