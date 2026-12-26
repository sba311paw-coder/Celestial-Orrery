export interface OverviewChipDismissParams {
  target: Node | null;
  cardEl: Pick<Node, 'contains'> | null;
  chipButtonEl: Pick<Node, 'contains'> | null;
}

/**
 * Determines whether a document mousedown/touchstart should fold the shared
 * overview/body telemetry card state. Returns false when the press is inside
 * either the open telemetry card (body card or overview popover) or the
 * top-row overview chip button, and true only when outside both.
 */
export function shouldCloseOverviewChipOnPointerDown({
  target,
  cardEl,
  chipButtonEl,
}: OverviewChipDismissParams): boolean {
  if (!target) return false;
  if (cardEl?.contains(target)) return false;
  if (chipButtonEl?.contains(target)) return false;
  // On phones the card lives in the bottom/side sheet, not in cardEl.
  if ((target as Element).closest?.('[data-testid="hud-bottom-sheet-region"]')) return false;
  return true;
}
