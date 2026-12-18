export interface AlertPopupHoldState {
  toolsMenuOpen: boolean;
  moreSystemsMenuOpen: boolean;
  alertsPopoverOpen: boolean;
  archiveModalOpen: boolean;
  searchResultsOpen: boolean;
  tickerFilterMenuOpen?: boolean;
  phoneSheetExpanded: boolean;
}

/**
 * Determines whether floating alert/resonance pop-ups should be held back
 * because a menu/popover is open or a phone bottom sheet is expanded above its title bar.
 * Held events still accumulate in the Alerts list and badge count, and re-appear once closed.
 */
export function shouldHoldAlertPopups(state: AlertPopupHoldState): boolean {
  return Boolean(
    state.toolsMenuOpen ||
      state.moreSystemsMenuOpen ||
      state.alertsPopoverOpen ||
      state.tickerFilterMenuOpen ||
      state.archiveModalOpen ||
      state.searchResultsOpen ||
      state.phoneSheetExpanded
  );
}
