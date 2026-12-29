import React, { Suspense, lazy, useState } from 'react';

const RomanViewer = lazy(() =>
  import('./RomanFirstImages').then((m) => ({ default: m.RomanViewerById }))
);

/** Cards that have a matching Roman first image (card entity id → image id). */
export const ROMAN_IMAGE_BY_ENTITY: Record<string, string> = {
  'gal-ngc1316': 'fornax-a',
  'cw-abell-3128': 'abell-3128',
  'mw-orion-nebula': 'orion-nebula',
  'mw-carina': 'carina-nebula',
  'gal-lmc': 'lmc-core',
  'mw-sgr-a': 'galactic-center',
  'bh-sgr-a': 'galactic-center',
};

export const SeenByRomanButton: React.FC<{ entityId: string }> = ({ entityId }) => {
  // Holds the card it was tapped on, so moving to another card closes the viewer
  const [openFor, setOpenFor] = useState<string | null>(null);
  const imageId = ROMAN_IMAGE_BY_ENTITY[entityId];
  if (!imageId) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpenFor(entityId)}
        className="w-full min-h-[44px] min-w-[44px] rounded-md border border-cyan-400/55 bg-cyan-500/18 hover:bg-cyan-500/28 text-xs font-medium text-cyan-100 cursor-pointer"
      >
        Seen by Roman
      </button>
      {openFor === entityId && (
        <Suspense fallback={null}>
          <RomanViewer imageId={imageId} onClose={() => setOpenFor(null)} />
        </Suspense>
      )}
    </>
  );
};
