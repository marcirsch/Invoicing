export function toggleArchiveSelection(
  selectedIds: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(selectedIds);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function toggleVisibleArchiveSelection(
  selectedIds: ReadonlySet<string>,
  visibleIds: readonly string[],
): Set<string> {
  const next = new Set(selectedIds);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => next.has(id));
  for (const id of visibleIds) {
    if (allVisibleSelected) next.delete(id);
    else next.add(id);
  }
  return next;
}

export function reconcileArchiveSelection(
  selectedIds: ReadonlySet<string>,
  archivedIds: readonly string[],
): Set<string> {
  const currentIds = new Set(archivedIds);
  return new Set([...selectedIds].filter((id) => currentIds.has(id)));
}
