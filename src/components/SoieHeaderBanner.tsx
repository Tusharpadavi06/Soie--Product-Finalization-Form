import { useState } from 'react';

interface SoieHeaderBannerProps {
  subtitle?: string;
  compact?: boolean;
}

export function SoieHeaderBanner({ subtitle, compact = false }: SoieHeaderBannerProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <div
      className={`w-full bg-[#efa4a9] border-b border-[#e39399] ${
        compact ? 'px-6 py-5 sm:px-10' : 'px-6 py-8 sm:px-12 sm:py-10'
      }`}
    >
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center">
          {!logoFailed ? (
            <img
              src="/assets/aistudio/Soie_Logo_b0c116bc.png"
              alt="SOIE SWA"
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className={`${compact ? 'h-10 sm:h-12' : 'h-14 sm:h-20'} w-auto object-contain select-none`}
              draggable={false}
            />
          ) : (
            <span
              className="font-serif text-4xl tracking-widest text-[#363333] font-semibold"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              SOIE
            </span>
          )}
        </div>

        <div className="sm:text-right">
          <h1
            className={`${
              compact ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
            } font-semibold tracking-tight text-[#363333] text-balance leading-tight`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Product Finalisation Form
          </h1>
          {subtitle && (
            <p className="mt-1 text-sm text-[#4a3739] font-medium">
              {subtitle}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
