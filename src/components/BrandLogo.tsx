import React from 'react';

interface BrandCrestProps {
  className?: string;
}

export const BrandCrest: React.FC<BrandCrestProps> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 100 100"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="svbCrestInlineBg" x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#003E68" />
        <stop offset="55%" stopColor="#002B49" />
        <stop offset="100%" stopColor="#04192B" />
      </linearGradient>
      <linearGradient id="svbCrestInlineChevron" x1="58" y1="26" x2="86" y2="74" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#0095D9" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="96" height="96" rx="22" fill="url(#svbCrestInlineBg)" />
    <rect x="4" y="4" width="92" height="92" rx="20" stroke="#38BDF8" strokeOpacity="0.28" strokeWidth="2" />
    <path
      d="M 47 30 H 29 C 22.5 30 19 33.8 19 39.5 C 19 45 22.5 48.2 29 49.5 L 38 51 C 44.5 52.3 48 55.5 48 61 C 48 66.5 44.5 70 38 70 H 18"
      stroke="#FFFFFF"
      strokeWidth="9.5"
      strokeLinecap="butt"
      strokeLinejoin="round"
    />
    <path d="M 63 27 L 85 50 L 63 73 L 56.5 66.2 L 72 50 L 56.5 33.8 Z" fill="url(#svbCrestInlineChevron)" />
  </svg>
);

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'dark',
  compact = false,
  className = '',
}) => {
  const isLightText = variant === 'dark';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <BrandCrest className={compact ? 'w-7 h-7 shrink-0' : 'w-9 h-9 shrink-0'} />
      <span className="inline-flex items-center gap-2 leading-none">
        <span className={`font-extrabold tracking-tight ${compact ? 'text-lg' : 'text-xl'} ${isLightText ? 'text-white' : 'text-[#002b49]'}`}>
          svb
        </span>
        <svg viewBox="0 0 18 24" className="w-2.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M2 2L14 12L2 22L0 19.2L8.8 12L0 4.8Z" fill="#00A3E0" />
        </svg>
        {!compact && (
          <span className={`pl-2 border-l text-left ${isLightText ? 'border-slate-700' : 'border-slate-300'}`}>
            <span className={`block font-bold text-xs sm:text-sm leading-tight ${isLightText ? 'text-white' : 'text-[#002b49]'}`}>
              Silicon Valley Bank
            </span>
            <span className={`block text-[10px] font-medium leading-tight ${isLightText ? 'text-cyan-300/90' : 'text-slate-500'}`}>
              A Division of First Citizens Bank
            </span>
          </span>
        )}
      </span>
    </span>
  );
};
