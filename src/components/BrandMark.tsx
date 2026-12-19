import React, { useState } from 'react';

export function RouteMateLogo({
  className = '',
  theme = 'light',
}: {
  className?: string;
  theme?: 'light' | 'dark';
}) {
  const isDark = theme === 'dark';

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <div
        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
          isDark
            ? 'bg-emerald-500/15 border border-emerald-400/35'
            : 'bg-[#050A14] shadow-sm'
        }`}
      >
        <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
          <path
            d="M8 28V8h10.5c4.8 0 8.1 3 8.1 7.2 0 4-2.9 6.8-7.4 7.3L27.5 28h-5.3l-6.2-5.7H13.5V28H8Z"
            fill="#10B981"
          />
          <path
            d="M6.5 28C11.5 20.5 17 17 28 15.5"
            stroke="#FFFFFF"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div className="flex flex-col text-left">
        <span
          className={`font-display text-2xl font-extrabold tracking-tight leading-none ${
            isDark ? 'text-white' : 'text-[#050A14]'
          }`}
        >
          Route<span className="text-[#10B981]">Mate</span>
        </span>
      </div>
    </div>
  );
}

export function RouteMateNavMark() {
  return (
    <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <div className="w-8 h-8 rounded-lg bg-[#050A14] dark:bg-emerald-500/15 dark:border dark:border-emerald-400/35 flex items-center justify-center overflow-hidden shrink-0">
        <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" aria-hidden="true">
          <path
            d="M8 25V7h8.5c4 0 6.8 2.6 6.8 6.3 0 3.4-2.5 5.8-6.2 6.2L23.5 25h-4.6l-5.3-5H12v5H8Z"
            fill="#10B981"
          />
          <path
            d="M7 25c4.5-6 9-8.8 17.5-10"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-[#050A14] dark:text-white whitespace-nowrap shrink-0">
        RouteMate
      </span>
    </div>
  );
}

const AVATAR_TONES = [
  'bg-[#050A14] text-white',
  'bg-[#065F46] text-white',
  'bg-[#1E293B] text-white',
  'bg-[#047857] text-white',
  'bg-[#334155] text-white',
];

export function DriverAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const toneIndex =
    name.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % AVATAR_TONES.length;

  const sizeClass =
    size === 'lg'
      ? 'w-14 h-14 text-lg'
      : size === 'sm'
      ? 'w-9 h-9 text-xs'
      : 'w-11 h-11 text-sm';

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={`${name} profile photo`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 shrink-0 select-none bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} ${AVATAR_TONES[toneIndex]} rounded-full flex items-center justify-center font-display font-bold tracking-tight shrink-0 select-none`}
      aria-label={name}
    >
      {initials || 'RM'}
    </div>
  );
}
