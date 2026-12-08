'use client';

import { useState } from 'react';
import { ACCENT_COLOR, APP_NAME, LOGO_PATH } from '@/config/brand';

interface BrandLogoProps {
  size?: number;
  accentColor?: string;
  className?: string;
}

export function BrandLogo({
  size = 34,
  accentColor = ACCENT_COLOR,
  className = '',
}: BrandLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (LOGO_PATH && !imgFailed) {
    return (
      <span
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-black/50 shadow-lg ${className}`}
        style={{ width: size, height: size, boxShadow: `0 0 18px ${accentColor}40` }}
      >
        <img
          src={LOGO_PATH}
          alt={APP_NAME}
          width={size}
          height={size}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-[#0e1017] shadow-lg ${className}`}
      style={{
        width: size,
        height: size,
        boxShadow: `0 0 20px ${accentColor}45`,
      }}
    >
      <svg
        viewBox="0 0 36 36"
        className="h-[68%] w-[68%]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="auralisWaveGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={accentColor} />
            <stop offset="100%" stopColor="#A855F7" />
          </linearGradient>
        </defs>
        <rect x="4" y="13" width="4" height="10" rx="2" fill="url(#auralisWaveGrad)" opacity="0.85">
          <animate attributeName="height" values="10;18;10" dur="1.4s" repeatCount="indefinite" />
          <animate attributeName="y" values="13;9;13" dur="1.4s" repeatCount="indefinite" />
        </rect>
        <rect x="11.5" y="7" width="4.5" height="22" rx="2.25" fill="url(#auralisWaveGrad)">
          <animate attributeName="height" values="22;12;22" dur="1.15s" repeatCount="indefinite" />
          <animate attributeName="y" values="7;12;7" dur="1.15s" repeatCount="indefinite" />
        </rect>
        <rect x="19.5" y="4" width="4.5" height="28" rx="2.25" fill="#FFFFFF">
          <animate attributeName="height" values="28;16;28" dur="1.3s" repeatCount="indefinite" />
          <animate attributeName="y" values="4;10;4" dur="1.3s" repeatCount="indefinite" />
        </rect>
        <rect x="27.5" y="10" width="4.5" height="16" rx="2.25" fill="url(#auralisWaveGrad)" opacity="0.9">
          <animate attributeName="height" values="16;24;16" dur="1.5s" repeatCount="indefinite" />
          <animate attributeName="y" values="10;6;10" dur="1.5s" repeatCount="indefinite" />
        </rect>
      </svg>
    </span>
  );
}
