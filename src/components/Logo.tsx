import React from 'react';

interface LogoProps {
  size?: number;
  framed?: boolean;
}

/**
 * Byte-Clean Logo strictly matching the Gemini brand palette:
 * - Deep Navy:   #182E46
 * - Slate Blue:  #395871
 * - Muted Steel: #6D8CA0
 * - Soft Mist:   #F2F7FA
 * Features: Levitating Capital "B", Anti-Gravity Broom Sweep, and Code Brackets { }.
 */
export const ByteCleanLogo: React.FC<LogoProps> = ({ size = 38, framed = true }) => {
  const svg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Byte-Clean logo"
    >
      {framed && (
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="16"
          fill="#F2F7FA"
          stroke="#DCE6EE"
          strokeWidth="2"
        />
      )}

      {/* Subtle anti-gravity sweep arc */}
      <path
        d="M15 44C21 49.5 34 50 45.5 43"
        stroke="#6D8CA0"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeDasharray="1 0"
        opacity="0.72"
      />
      <circle cx="29" cy="51.5" r="1.4" fill="#6D8CA0" opacity="0.7" />
      <circle cx="34.5" cy="51" r="1.1" fill="#395871" opacity="0.6" />

      {/* Left floating code bracket { */}
      <path
        d="M15.5 24.5C13.5 24.5 13.5 26 13.5 27.5C13.5 28.8 12.2 29.4 11.4 29.5C12.2 29.6 13.5 30.2 13.5 31.5C13.5 33 13.5 34.5 15.5 34.5"
        stroke="#6D8CA0"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Top-right floating code brackets { } */}
      <path
        d="M44 13.5C42.8 13.5 42.8 14.4 42.8 15.3C42.8 16.1 42 16.5 41.5 16.6C42 16.7 42.8 17.1 42.8 17.9C42.8 18.8 42.8 19.7 44 19.7"
        stroke="#6D8CA0"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M48.5 16.5C49.7 16.5 49.7 17.4 49.7 18.3C49.7 19.1 50.5 19.5 51 19.6C50.5 19.7 49.7 20.1 49.7 20.9C49.7 21.8 49.7 22.7 48.5 22.7"
        stroke="#6D8CA0"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Levitating Capital "B" in Deep Navy */}
      <path
        d="M21.5 16.5H32.2C36.6 16.5 39.4 18.8 39.4 22.4C39.4 25.1 37.8 27 35.4 27.8C38.4 28.6 40.3 30.9 40.3 34.1C40.3 38.4 37.1 41.2 32.1 41.2H21.5V16.5ZM26.8 26.2H31.5C33.3 26.2 34.4 25.2 34.4 23.6C34.4 22 33.3 21 31.5 21H26.8V26.2ZM26.8 36.7H32.1C34.1 36.7 35.3 35.6 35.3 33.7C35.3 31.9 34.1 30.8 32.1 30.8H26.8V36.7Z"
        fill="#182E46"
      />

      {/* Anti-Gravity Cleaning Broom (diagonal bottom-right) */}
      <g transform="translate(32, 26)">
        {/* Broom handle */}
        <path
          d="M17.5 2.5L9.8 14.5"
          stroke="#395871"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M17.5 2.5L9.8 14.5"
          stroke="#6D8CA0"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        {/* Collar */}
        <rect
          x="6.3"
          y="13.1"
          width="6.8"
          height="3.2"
          rx="1.2"
          transform="rotate(32 9.7 14.7)"
          fill="#182E46"
        />
        {/* Bristles */}
        <path
          d="M7.2 15.2L13.5 19.2L10.6 25.6C9.7 26 8.3 25.4 7.4 24.4L6.2 25.2L4.6 23.8L3.4 24.2L1.8 21.8L7.2 15.2Z"
          fill="#6D8CA0"
          stroke="#182E46"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M6.8 18.8L4.8 22.8M9.3 20.1L7.8 24.1"
          stroke="#F2F7FA"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );

  return svg;
};
