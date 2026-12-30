/**
 * Child screens (architecture §11.6): a long press must not open the browser's context menu (copy
 * image, open link…). Put on the root of a child screen; the event bubbles up from every element.
 */
export function preventContextMenu(e: Event): void {
  e.preventDefault();
}
