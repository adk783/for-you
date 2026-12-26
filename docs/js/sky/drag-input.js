/**
 * Turns one finger, or the mouse, into calls on the look control.
 */

const PRIMARY_BUTTON = 0;

/**
 * Listens to an element.
 * @param {HTMLElement} element
 * @param {{ onGrab: () => void, onDrag: (deltaX: number, deltaY: number) => void, onRelease: () => void }} handlers
 */
export function listenToDrag(element, { onGrab, onDrag, onRelease }) {
  let activePointer = null;
  let lastX = 0;
  let lastY = 0;

  function release(event) {
    if (event.pointerId === activePointer) {
      activePointer = null;
      onRelease();
    }
  }

  element.addEventListener('pointerdown', (event) => {
    if (activePointer !== null || event.button !== PRIMARY_BUTTON) {
      return;
    }
    activePointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    element.setPointerCapture(event.pointerId);
    onGrab();
  });
  element.addEventListener('pointermove', (event) => {
    if (event.pointerId === activePointer) {
      onDrag(event.clientX - lastX, event.clientY - lastY);
      lastX = event.clientX;
      lastY = event.clientY;
    }
  });
  element.addEventListener('pointerup', release);
  element.addEventListener('pointercancel', release);
}
