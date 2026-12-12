/**
 * Moving through the preset list with the keyboard. `visible` holds the slots
 * the list shows, in order (a filter may hide some); the result is the slot to
 * select, or null when the list is empty. The ends do not wrap around.
 */
export function stepSlot(visible: number[], current: number, direction: 1 | -1): number | null {
  if (!visible.length) return null;
  const at = visible.indexOf(current);
  if (at >= 0) return visible[Math.max(0, Math.min(visible.length - 1, at + direction))]!;
  // The current slot is hidden: go to the nearest listed one in that direction, or the last one that way.
  if (direction === 1) return visible.find(s => s > current) ?? visible[visible.length - 1]!;
  return [...visible].reverse().find(s => s < current) ?? visible[0]!;
}
