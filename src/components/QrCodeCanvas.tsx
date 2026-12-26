import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';
import { shareFileInApp } from '../native/viewEvent';

interface QrCodeCanvasProps {
  value: string;
  size?: number;
  label?: string;
  downloadFilename?: string;
  compact?: boolean;
}

export const QrCodeCanvas: React.FC<QrCodeCanvasProps> = ({
  value,
  size = 184,
  label = 'Scan QR code to open view',
  downloadFilename = 'celestial-orrery-qr.png',
  compact = false,
}) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);

    QRCode.toDataURL(value, {
      width: Math.max(size * 2, 320),
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#050811',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) {
          setDataUrl(null);
          setError('Unable to generate QR code for this link.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [size, value]);

  const handleDownload = () => {
    if (!dataUrl || shareFileInApp(dataUrl, downloadFilename)) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = downloadFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className={`flex flex-col items-center ${compact ? 'gap-2' : 'gap-2.5'}`}>
      <div
        className="rounded-lg bg-white p-2 border border-slate-700/80 shadow-lg flex items-center justify-center"
        style={{ width: size + 16, height: size + 16 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={label}
            width={size}
            height={size}
            className="block rounded-sm select-none"
          />
        ) : error ? (
          <span className="text-[11px] text-slate-700 text-center px-2">{error}</span>
        ) : (
          <span className="text-[11px] text-slate-400 font-mono-tabular">Generating QR…</span>
        )}
      </div>

      {dataUrl && (
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-700/90 bg-slate-900/80 text-[11px] font-medium text-slate-200 hover:text-white hover:border-cyan-400/50 transition-colors cursor-pointer"
        >
          <Download className="w-3 h-3 text-cyan-400" aria-hidden="true" />
          <span>Download QR PNG</span>
        </button>
      )}
    </div>
  );
};
