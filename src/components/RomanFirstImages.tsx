/** Roman first images gallery and viewer. Its own lazy chunk: import only with React.lazy. */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, X } from 'lucide-react';
import {
  ROMAN_FIRST_IMAGES,
  ROMAN_FIRST_IMAGES_PAGE,
  type RomanFirstImage,
} from '../data/romanFirstImages';
import { usePhoneSheet } from './SheetFold';

const TOUCH = 'min-h-[44px] min-w-[44px]';
const LINK = `${TOUCH} inline-flex items-center gap-1.5 text-[11px] font-medium text-cyan-200 underline underline-offset-2`;

// The iOS app's bridge sends https links to the in-app browser, as for Help & Support
const NasaLink = ({ children }: { children: React.ReactNode }) => (
  <a href={ROMAN_FIRST_IMAGES_PAGE} target="_blank" rel="noopener" className={LINK}>
    {children}
    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
  </a>
);

export const closeOnEscape =
  (onClose: () => void) =>
  (event: Pick<KeyboardEvent, 'key' | 'preventDefault' | 'stopPropagation'>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };

const RomanViewer: React.FC<{ image: RomanFirstImage; onClose: () => void }> = ({
  image,
  onClose,
}) => {
  const [failed, setFailed] = useState(false);
  const sheet = usePhoneSheet({ id: 'romanViewer', open: true, onClose });

  useEffect(() => {
    const onKeyDown = closeOnEscape(onClose);
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <>
      {createPortal(
        <div
          role="dialog"
          aria-modal={sheet.folded ? undefined : true}
          aria-label={image.title}
          data-label-keepout="true"
          {...sheet.rootProps}
          style={sheet.style}
          className="pointer-events-auto fixed inset-0 z-[100] flex flex-col bg-black/95 text-slate-100 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white">{image.title}</h2>
              <p className="text-caption-2 text-slate-300">{image.credit}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {/* The shared fold button is 40px; these need 44 */}
              <span className="inline-flex [&_button]:min-h-[44px] [&_button]:min-w-[44px]">
                {sheet.foldButton}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close image"
                className={`${TOUCH} inline-flex items-center justify-center gap-1 rounded-md border border-white/20 bg-white/[0.08] px-3 text-xs font-medium cursor-pointer`}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Close</span>
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0 flex items-center justify-center p-2">
            {failed ? (
              <NasaLink>Image unavailable. See it on NASA’s site</NasaLink>
            ) : (
              <img
                src={image.largeUrl}
                alt={`${image.title}, seen by the Roman Space Telescope`}
                decoding="async"
                onError={() => setFailed(true)}
                className="max-h-full max-w-full object-contain"
              />
            )}
          </div>
        </div>,
        document.body
      )}
      {sheet.foldedBar}
    </>
  );
};

/** One image by id, opened from a "Seen by Roman" button. */
export const RomanViewerById: React.FC<{ imageId: string; onClose: () => void }> = ({
  imageId,
  onClose,
}) => {
  const image = ROMAN_FIRST_IMAGES.find((i) => i.id === imageId);
  return image ? <RomanViewer image={image} onClose={onClose} /> : null;
};

export function RomanGalleryView({
  shown,
  failed,
  onShow,
  onPick,
  onFail,
}: {
  shown: boolean;
  failed: string[];
  onShow: () => void;
  onPick: (image: RomanFirstImage) => void;
  onFail: (id: string) => void;
}) {
  return (
    <div className="space-y-2 pt-2 border-t border-slate-800/80">
      <div className="text-caption-2 font-medium uppercase tracking-wider text-slate-400">
        First images · 7 Dec 2026
      </div>
      {!shown ? (
        <button
          type="button"
          onClick={onShow}
          className={`${TOUCH} w-full rounded-lg border border-cyan-400/55 bg-cyan-500/18 hover:bg-cyan-500/28 text-xs font-semibold text-cyan-100 cursor-pointer`}
        >
          Show first images
        </button>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            {ROMAN_FIRST_IMAGES.map((image) =>
              failed.includes(image.id) ? (
                <a
                  key={image.id}
                  href={ROMAN_FIRST_IMAGES_PAGE}
                  target="_blank"
                  rel="noopener"
                  className={`${TOUCH} aspect-square flex items-center justify-center rounded-md border border-slate-700 p-1 text-center text-caption-2 text-cyan-200 underline`}
                >
                  {image.title}: see on NASA’s site
                </a>
              ) : (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => onPick(image)}
                  className={`${TOUCH} aspect-square overflow-hidden rounded-md border border-slate-700 bg-black cursor-pointer`}
                >
                  <img
                    src={image.thumbUrl}
                    alt={`${image.title}, seen by the Roman Space Telescope`}
                    loading="lazy"
                    decoding="async"
                    onError={() => onFail(image.id)}
                    className="w-full h-full object-cover"
                  />
                </button>
              )
            )}
          </div>
          <a
            href={ROMAN_FIRST_IMAGES_PAGE}
            target="_blank"
            rel="noopener"
            className={LINK}
          >
            See all first images on NASA’s site
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>
        </>
      )}
    </div>
  );
}

export default function RomanFirstImages() {
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const [picked, setPicked] = useState<RomanFirstImage | null>(null);

  return (
    <>
      <RomanGalleryView
        shown={shown}
        failed={failed}
        onShow={() => setShown(true)}
        onPick={setPicked}
        onFail={(id) => setFailed((ids) => [...ids, id])}
      />
      {picked && <RomanViewer image={picked} onClose={() => setPicked(null)} />}
    </>
  );
}
