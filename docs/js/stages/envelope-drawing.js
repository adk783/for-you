/**
 * Builds the envelope out of layers: the back with its lining, the flap with its seal, the front
 * pocket with its folded panels. Placement and motion live in envelope.js, looks in envelope.css.
 */
import { createFlapChart, createPocketChart } from './envelope-lining.js';
import { createSeal, createSealBack } from './envelope-seal.js';
import { outlineEnvelope } from './envelope-shapes.js';

function createLayer(className, children = []) {
  const element = document.createElement('div');
  element.className = className;
  element.append(...children);
  return element;
}

/** A cut piece of paper. The wrapper carries the shadow, so that it follows the cut. */
function createPanel(name) {
  return createLayer(`envelope-panel envelope-panel-${name}`, [
    createLayer('envelope-cut paper'),
  ]);
}

function createFlap() {
  const outsideShade = createLayer('envelope-flap-shade');
  const insideShade = createLayer('envelope-flap-shade');
  const outside = createLayer('envelope-flap-face envelope-flap-outside', [
    createPanel('flap'),
    createLayer('envelope-flap-rule'),
    createLayer('envelope-flap-field paper'),
    outsideShade,
    createSeal(),
  ]);
  const inside = createLayer('envelope-flap-face envelope-flap-inside', [
    createSealBack(),
    createPanel('open-flap'),
    createLayer('envelope-lining', [createFlapChart()]),
    insideShade,
  ]);
  return { flap: createLayer('envelope-flap', [outside, inside]), outsideShade, insideShade };
}

/**
 * @typedef {Object} EnvelopeElements
 * @property {HTMLElement} slot          Clips the envelope while it comes out of the line.
 * @property {HTMLElement} body          Holds the three layers.
 * @property {HTMLElement[]} layers      Back, flap layer and front: move together.
 * @property {HTMLElement} flapLayer
 * @property {HTMLElement} flap
 * @property {HTMLElement} flapShadow    Shadow of the flap on the pocket.
 * @property {HTMLElement} outsideShade  Darkens the flap as it turns away from the light.
 * @property {HTMLElement} insideShade   Same, for its lining.
 * @property {HTMLElement} name
 */

/**
 * Creates the envelope, closed. Every element is decorative: the button is the caller's job.
 * @param {{ recipientName: string }} texts
 * @returns {EnvelopeElements}
 */
export function createEnvelopeDrawing({ recipientName }) {
  const { flap, outsideShade, insideShade } = createFlap();
  const flapShadow = createLayer('envelope-flap-shadow');
  const name = createLayer('envelope-name', [recipientName]);
  const back = createLayer('envelope-layer envelope-back paper', [
    createLayer('envelope-pocket-lining', [createPocketChart()]),
  ]);
  const flapLayer = createLayer('envelope-layer envelope-flap-layer', [flap]);
  const front = createLayer('envelope-layer envelope-front', [
    createLayer('envelope-pocket', [
      createPanel('left'),
      createPanel('right'),
      createPanel('bottom'),
    ]),
    flapShadow,
    name,
  ]);
  const layers = [back, flapLayer, front];
  const body = createLayer('envelope-body', layers);
  const slot = createLayer('envelope-slot', [body]);

  slot.setAttribute('aria-hidden', 'true');
  return { slot, body, layers, flapLayer, flap, flapShadow, outsideShade, insideShade, name };
}

/**
 * Cuts the paper to size.
 * @param {HTMLElement} body
 * @param {import('./envelope-geometry.js').EnvelopeBox} envelope
 */
export function cutEnvelope(body, envelope) {
  const outlines = outlineEnvelope(envelope);
  const properties = {
    '--envelope-width': `${envelope.width}px`,
    '--flap-depth': `${envelope.flapDepth}px`,
    '--cut-flap': `path("${outlines.flap}")`,
    '--cut-flap-rule': `path("${outlines.flapRule}")`,
    '--cut-flap-field': `path("${outlines.flapField}")`,
    '--cut-open-flap': `path("${outlines.openFlap}")`,
    '--cut-flap-lining': `path("${outlines.flapLining}")`,
    '--cut-left-panel': `path("${outlines.leftPanel}")`,
    '--cut-right-panel': `path("${outlines.rightPanel}")`,
    '--cut-bottom-panel': `path("${outlines.bottomPanel}")`,
  };
  for (const [name, value] of Object.entries(properties)) {
    body.style.setProperty(name, value);
  }
}
