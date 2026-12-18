import React, { createContext, useContext } from 'react';
import type { HudLayoutMode } from '../data/hudLayout';

export interface HudContainerContextValue {
  inSheet: boolean;
  layoutMode: HudLayoutMode;
}

const DEFAULT_VALUE: HudContainerContextValue = {
  inSheet: false,
  layoutMode: 'desktop',
};

const HudContainerContext = createContext<HudContainerContextValue>(DEFAULT_VALUE);

export const HudContainerProvider = HudContainerContext.Provider;

export function useHudContainer(): HudContainerContextValue {
  return useContext(HudContainerContext);
}
