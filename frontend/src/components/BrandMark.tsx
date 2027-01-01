import React from "react";

interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = "w-9 h-9" }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill="#1E1915" />
      <rect
        x="3.5"
        y="3.5"
        width="57"
        height="57"
        rx="12.5"
        stroke="#E4D7C3"
        strokeOpacity="0.18"
        strokeWidth="1.2"
      />
      <path
        d="M14.5 45L24.5 16.5H31.2L39.5 45H33L31.1 38H23.1L21 45H14.5ZM24.9 32.3H29.4L27.3 24.4L24.9 32.3Z"
        fill="#F7F3EC"
      />
      <path d="M36.8 16.5H43.1L49.5 45H43.1L36.8 16.5Z" fill="#C85228" />
      <rect x="14.5" y="48" width="35" height="2.4" rx="1.2" fill="#C5862B" />
    </svg>
  );
}
