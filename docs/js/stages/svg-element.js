/**
 * Creates an SVG element with its attributes and children.
 */

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/**
 * @param {string} tagName
 * @param {Object<string, string|number>} [attributes]
 * @param {SVGElement[]} [children]
 * @returns {SVGElement}
 */
export function createSvgElement(tagName, attributes = {}, children = []) {
  const element = document.createElementNS(SVG_NAMESPACE, tagName);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  element.append(...children);
  return element;
}
