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
        compact ? 'px-4 sm:px-8 py-4 sm:py-5' : 'px-5 sm:px-10 py-6 sm:py-8'
      }`}
    >
      <div className="w-full grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
        {/* Left corner: SOIE Logo */}
        <div className="flex items-center justify-center sm:justify-start">
          {!logoFailed ? (
            <img
              src="/assets/aistudio/Soie_Logo_b0c116bc.png"
              alt="SOIE SWA"
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className={`${compact ? 'h-9 sm:h-11' : 'h-12 sm:h-16'} w-auto object-contain select-none`}
              draggable={false}
            />
          ) : (
            <span
              className="font-serif text-3xl sm:text-4xl tracking-widest text-[#363333] font-semibold"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              SOIE
            </span>
          )}
        </div>

        {/* Center: Product Selection Form */}
        <div className="text-center">
          <h1
            className={`${
              compact ? 'text-xl sm:text-3xl' : 'text-2xl sm:text-4xl'
            } font-semibold tracking-tight text-[#363333] leading-tight whitespace-nowrap`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Product Selection Form
          </h1>
          {subtitle && (
            <p className="mt-0.5 text-xs sm:text-sm text-[#4a3739] font-medium">
              {subtitle}
            </p>
          )}
        </div>

        {/* Right spacer to keep title centered on desktop */}
        <div className="hidden sm:block" aria-hidden="true" />
      </div>
    </div>
  );
}
