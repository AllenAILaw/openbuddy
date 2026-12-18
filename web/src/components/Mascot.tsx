import React from 'react';

export function BuddyMascot({ colored = false, size = 150, className = '' }: { colored?: boolean; size?: number; className?: string }) {
  const stroke = colored ? '#2b2e33' : '#4b4e52';
  const sw = colored ? 4 : 1.1;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="OpenBuddy mascot">
      <defs>
        <linearGradient id="buddyHead" x1="40" y1="35" x2="160" y2="135" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f5f7fa" /><stop offset="1" stopColor="#b9c1cc" />
        </linearGradient>
        <linearGradient id="buddyBody" x1="60" y1="120" x2="140" y2="195" gradientUnits="userSpaceOnUse">
          <stop stopColor="#eef1f5" /><stop offset="1" stopColor="#98a2b0" />
        </linearGradient>
        <linearGradient id="buddyVisor" x1="65" y1="58" x2="135" y2="112" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3c424a" /><stop offset="1" stopColor="#14171a" />
        </linearGradient>
        <radialGradient id="buddyGlow" cx="0.5" cy="0.5" r="0.5">
          <stop stopColor="#5ff2c3" stopOpacity="0.55" /><stop offset="1" stopColor="#5ff2c3" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* ears */}
      <path d="M56 62 C50 40 54 24 66 18 C78 26 86 40 88 52" fill={colored ? 'url(#buddyBody)' : '#fff'} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
      <path d="M144 62 C150 40 146 24 134 18 C122 26 114 40 112 52" fill={colored ? 'url(#buddyBody)' : '#fff'} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
      <path d="M63 48 C62 38 64 31 68 27 C73 32 77 40 79 47 Z" fill={colored ? '#8d98a8' : 'none'} stroke={stroke} strokeWidth={sw * 0.8} />
      <path d="M137 48 C138 38 136 31 132 27 C127 32 123 40 121 47 Z" fill={colored ? '#8d98a8' : 'none'} stroke={stroke} strokeWidth={sw * 0.8} />
      {/* body */}
      <path d="M70 128 C62 146 60 166 66 184 C78 194 122 194 134 184 C140 166 138 146 130 128 Z" fill={colored ? 'url(#buddyBody)' : '#fff'} stroke={stroke} strokeWidth={sw} />
      {/* left arm */}
      <path d="M68 138 C50 140 34 154 32 172 C36 184 54 184 64 172 C68 164 72 154 74 146" fill={colored ? 'url(#buddyBody)' : '#fff'} stroke={stroke} strokeWidth={sw} />
      <path d="M42 164 C50 168 58 166 64 160" stroke={stroke} strokeWidth={sw * 0.7} />
      {/* right arm */}
      <path d="M132 138 C150 140 164 152 168 168 C164 180 148 180 138 170 C134 162 130 154 128 146" fill={colored ? 'url(#buddyBody)' : '#fff'} stroke={stroke} strokeWidth={sw} />
      {/* feet */}
      <ellipse cx="80" cy="186" rx="17" ry="9" fill={colored ? 'url(#buddyBody)' : '#fff'} stroke={stroke} strokeWidth={sw} />
      <ellipse cx="120" cy="186" rx="17" ry="9" fill={colored ? 'url(#buddyBody)' : '#fff'} stroke={stroke} strokeWidth={sw} />
      <ellipse cx="80" cy="186" rx="7" ry="4" fill={colored ? '#5b6472' : 'none'} stroke={stroke} strokeWidth={sw * 0.7} />
      <ellipse cx="120" cy="186" rx="7" ry="4" fill={colored ? '#5b6472' : 'none'} stroke={stroke} strokeWidth={sw * 0.7} />
      {/* head */}
      <rect x="42" y="44" width="116" height="86" rx="34" fill={colored ? 'url(#buddyHead)' : '#fff'} stroke={stroke} strokeWidth={sw} />
      {/* headset sides */}
      <ellipse cx="38" cy="88" rx="13" ry="19" fill={colored ? '#cbd2dc' : '#fff'} stroke={stroke} strokeWidth={sw} />
      <ellipse cx="162" cy="88" rx="13" ry="19" fill={colored ? '#cbd2dc' : '#fff'} stroke={stroke} strokeWidth={sw} />
      <ellipse cx="38" cy="88" rx="6" ry="10" fill={colored ? '#8792a2' : 'none'} stroke={stroke} strokeWidth={sw * 0.7} />
      <ellipse cx="162" cy="88" rx="6" ry="10" fill={colored ? '#8792a2' : 'none'} stroke={stroke} strokeWidth={sw * 0.7} />
      {/* visor */}
      <rect x="58" y="58" width="84" height="52" rx="20" fill={colored ? 'url(#buddyVisor)' : '#fff'} stroke={stroke} strokeWidth={sw} />
      {colored ? (
        <>
          <ellipse cx="88" cy="84" rx="15" ry="20" fill="url(#buddyGlow)" />
          <ellipse cx="113" cy="84" rx="15" ry="20" fill="url(#buddyGlow)" />
          <rect x="84" y="72" width="8" height="24" rx="4" fill="#58f0c1" />
          <rect x="108" y="72" width="8" height="24" rx="4" fill="#58f0c1" />
          <circle cx="126" cy="68" r="2.3" fill="#58f0c1" />
          <circle cx="72" cy="96" r="1.6" fill="#58f0c1" />
        </>
      ) : (
        <>
          <rect x="83" y="72" width="7" height="22" rx="3.5" stroke={stroke} strokeWidth={sw} />
          <rect x="108" y="72" width="7" height="22" rx="3.5" stroke={stroke} strokeWidth={sw} />
          {/* wireframe grid */}
          <path d="M60 74 H140 M60 88 H140 M60 100 H140 M42 70 H158 M42 88 H158 M42 102 H158" stroke={stroke} strokeWidth={0.5} opacity="0.55" />
          <path d="M22 66 C24 42 44 30 100 30 C156 30 176 42 178 66" stroke={stroke} strokeWidth={0.5} opacity="0.35" />
        </>
      )}
      {/* belly detail */}
      <rect x="86" y="144" width="28" height="24" rx="8" fill={colored ? '#c5ccd6' : 'none'} stroke={stroke} strokeWidth={sw * 0.7} />
      {colored && <path d="M94 156 l6 6 l6 -6" stroke="#5b6472" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

export function OpenBuddyLogo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect width="32" height="32" rx="9" fill="#17191b" />
      <path d="M8 13 L6.5 7 L12 10.2 M24 13 L25.5 7 L20 10.2" stroke="#58f0c1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x="6" y="10" width="20" height="14" rx="7" fill="#f4f6f8" />
      <rect x="10" y="13" width="12" height="8" rx="4" fill="#17191b" />
      <rect x="13" y="15" width="2" height="4" rx="1" fill="#58f0c1" />
      <rect x="17" y="15" width="2" height="4" rx="1" fill="#58f0c1" />
    </svg>
  );
}
