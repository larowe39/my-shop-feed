export type CollectionTouch = { identifier: number; x: number; y: number };
export type CollectionDrag = { start: CollectionTouch; moved: boolean; current: CollectionTouch };
export type CollectionDropTarget = { listId: number; left: number; top: number; right: number; bottom: number };

const intentPixels = 28;
const valid = (point: CollectionTouch) => Number.isSafeInteger(point.identifier) &&
  point.identifier >= 0 && Number.isFinite(point.x) && Number.isFinite(point.y);

export function beginCollectionDrag(start: CollectionTouch): CollectionDrag | null {
  return valid(start) ? { start: { ...start }, current: { ...start }, moved: false } : null;
}

export function moveCollectionDrag(drag: CollectionDrag, point: CollectionTouch): CollectionDrag {
  if (!valid(point) || drag.start.identifier !== point.identifier) return drag;
  const distance = Math.hypot(point.x - drag.start.x, point.y - drag.start.y);
  return { start: drag.start, current: { ...point }, moved: drag.moved || distance >= intentPixels };
}

export function finishCollectionDrag(
  drag: CollectionDrag | null, final: CollectionTouch, targets: readonly CollectionDropTarget[], dropped: boolean,
): number | null {
  if (!dropped || !drag?.moved || !valid(final) || final.identifier !== drag.start.identifier) return null;
  const match = targets.filter((area) => Number.isSafeInteger(area.listId) && area.listId > 0 &&
    [area.left, area.top, area.right, area.bottom].every(Number.isFinite) &&
    final.x >= area.left && final.x < area.right && final.y >= area.top && final.y < area.bottom);
  return match.length === 1 ? match[0].listId : null;
}
