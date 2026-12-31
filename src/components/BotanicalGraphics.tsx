import React from 'react';

/**
 * Ultra-faint botanical leaf watermark behind the top header area (3.5% opacity in #173F26).
 * Purely decorative so the warm ivory canvas feels grounded like a classic apothecary ledger.
 */
export const HeaderBotanicalWatermark: React.FC = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none select-none absolute inset-x-0 top-0 overflow-hidden h-[240px] sm:h-[260px] z-0 print:hidden"
  >
    {/* Left delicate botanical sprig — anchored so it shows on both mobile and desktop */}
    <svg
      viewBox="0 0 180 220"
      fill="none"
      className="absolute -left-5 -top-4 w-[132px] h-[162px] sm:w-[175px] sm:h-[214px] text-[#173F26] opacity-[0.048] sm:opacity-[0.042] -rotate-12"
    >
      <path
        d="M60 220 C68 164, 88 114, 124 58"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M74 166 C46 158, 28 140, 22 114 C48 122, 66 138, 74 166 Z"
        fill="currentColor"
      />
      <path
        d="M88 130 C118 126, 140 110, 152 82 C126 88, 102 104, 88 130 Z"
        fill="currentColor"
      />
      <path
        d="M106 94 C84 82, 68 64, 64 38 C88 46, 102 66, 106 94 Z"
        fill="currentColor"
      />
    </svg>

    {/* Right botanical sprig — anchored behind header actions on both mobile and desktop */}
    <svg
      viewBox="0 0 240 260"
      fill="none"
      className="absolute -right-8 -top-6 w-[168px] h-[184px] sm:w-[235px] sm:h-[256px] text-[#173F26] opacity-[0.048] sm:opacity-[0.042] rotate-12"
    >
      <path
        d="M120 260 C112 188, 128 118, 174 44"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M124 198 C92 192, 68 172, 58 144 C88 148, 114 166, 124 198 Z"
        fill="currentColor"
      />
      <path
        d="M124 162 C158 156, 188 136, 202 104 C168 110, 140 130, 124 162 Z"
        fill="currentColor"
      />
      <path
        d="M138 122 C108 112, 86 90, 78 60 C108 68, 128 90, 138 122 Z"
        fill="currentColor"
      />
      <path
        d="M150 92 C180 86, 208 68, 222 38 C192 44, 166 62, 150 92 Z"
        fill="currentColor"
      />
      <path
        d="M174 44 C164 26, 170 8, 182 -4 C194 12, 190 30, 174 44 Z"
        fill="currentColor"
      />
    </svg>
  </div>
);

/**
 * Empty Patients State: minimal clinic ledger card with a calm sprig of homeopathic leaves.
 */
export const EmptyPatientsIllustration: React.FC<{ className?: string }> = ({
  className = 'w-40 h-32',
}) => (
  <svg
    viewBox="0 0 180 140"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    {/* Organic tinted blobs */}
    <path
      d="M28 74C22 44 46 20 82 22C116 24 148 36 154 68C160 100 134 122 94 120C54 118 34 102 28 74Z"
      fill="#E6EDE8"
    />
    <path
      d="M106 28C122 18 148 24 152 44C156 64 138 78 120 72C102 66 90 38 106 28Z"
      fill="#B7E4C7"
      fillOpacity="0.45"
    />

    {/* Ledger card shadow shape */}
    <rect x="44" y="34" width="84" height="84" rx="10" fill="#DCE5DF" fillOpacity="0.6" />

    {/* Clinic ledger card */}
    <rect
      x="40"
      y="30"
      width="84"
      height="84"
      rx="10"
      fill="#FFFFFF"
      stroke="#173F26"
      strokeWidth="1.5"
    />
    {/* Top ledger spine strip */}
    <path
      d="M40 48H124"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    {/* Card index circles */}
    <circle cx="54" cy="39" r="2.2" fill="#173F26" />
    <path d="M62 39H94" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.55" />

    {/* Ruled ledger lines */}
    <circle cx="55" cy="64" r="5" fill="#E6EDE8" stroke="#173F26" strokeWidth="1.5" />
    <path d="M67 62H106" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M67 68H94" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />

    <path d="M51 84H106" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.32" />
    <path d="M51 95H98" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.32" />
    <path d="M51 105H82" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.22" />

    {/* Sprig of homeopathic leaves tucked gracefully beside the ledger */}
    <path
      d="M114 114C122 96 132 76 144 48"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <path
      d="M126 91C114 86 108 78 108 68C118 70 126 78 126 91Z"
      fill="#DCEBE1"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <path
      d="M132 76C144 74 152 67 156 56C144 58 136 65 132 76Z"
      fill="#B7E4C7"
      fillOpacity="0.85"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <path
      d="M144 48C141 38 144 30 150 24C156 32 154 42 144 48Z"
      fill="#DCEBE1"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Empty Store Stock State: two amber/green apothecary dropper bottles with a gentle leaf stem.
 */
export const EmptyStockIllustration: React.FC<{ className?: string }> = ({
  className = 'w-40 h-32',
}) => (
  <svg
    viewBox="0 0 180 140"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    {/* Organic tinted blobs */}
    <path
      d="M24 80C22 46 52 24 90 24C128 24 154 48 152 80C150 112 122 122 88 120C54 118 26 112 24 80Z"
      fill="#E6EDE8"
    />
    <path
      d="M34 50C38 30 58 22 76 30C90 36 86 58 68 64C50 70 30 68 34 50Z"
      fill="#B7E4C7"
      fillOpacity="0.5"
    />

    {/* Subtle shelf baseline */}
    <path
      d="M36 112H144"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinecap="round"
      opacity="0.35"
    />

    {/* Left leaf stem rising behind the amber bottle */}
    <path
      d="M50 112C44 92 40 72 42 50"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <path
      d="M44 86C32 82 26 74 26 64C36 66 42 74 44 86Z"
      fill="#B7E4C7"
      fillOpacity="0.75"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <path
      d="M42 64C36 56 38 46 44 38C50 46 50 56 42 64Z"
      fill="#DCEBE1"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />

    {/* Tall amber-tinted apothecary dropper bottle */}
    <g>
      {/* Dropper bulb */}
      <path
        d="M73 30C73 25 76 22 80 22C84 22 87 25 87 30V38H73V30Z"
        fill="#173F26"
        fillOpacity="0.14"
        stroke="#173F26"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Bottle cap collar */}
      <rect
        x="69"
        y="37"
        width="22"
        height="8"
        rx="2.5"
        fill="#FFFFFF"
        stroke="#173F26"
        strokeWidth="1.5"
      />
      {/* Bottle body */}
      <path
        d="M72 45H88L95 57C96.5 59.5 97 62 97 65V106C97 109.3 94.3 112 91 112H69C65.7 112 63 109.3 63 106V65C63 62 63.5 59.5 65 57L72 45Z"
        fill="#F4E6C8"
        stroke="#173F26"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Bottle label */}
      <rect
        x="68"
        y="69"
        width="24"
        height="26"
        rx="3"
        fill="#FFFFFF"
        stroke="#173F26"
        strokeWidth="1.5"
      />
      <path d="M73 78H87" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
      <path d="M75 85H85" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.35" />
    </g>

    {/* Smaller sage-green dropper bottle in front right */}
    <g>
      <path
        d="M115 48C115 44 117.5 41 121 41C124.5 41 127 44 127 48V54H115V48Z"
        fill="#DCEBE1"
        stroke="#173F26"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <rect
        x="112"
        y="54"
        width="18"
        height="7"
        rx="2"
        fill="#FFFFFF"
        stroke="#173F26"
        strokeWidth="1.5"
      />
      <path
        d="M114 61H128L134 71C135 72.8 135.5 74.8 135.5 77V106C135.5 109.3 132.8 112 129.5 112H112.5C109.2 112 106.5 109.3 106.5 106V77C106.5 74.8 107 72.8 108 71L114 61Z"
        fill="#B7E4C7"
        fillOpacity="0.65"
        stroke="#173F26"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <rect
        x="111"
        y="79"
        width="20"
        height="19"
        rx="2.5"
        fill="#FFFFFF"
        stroke="#173F26"
        strokeWidth="1.5"
      />
      <circle cx="121" cy="88.5" r="3" fill="#DCEBE1" stroke="#173F26" strokeWidth="1.5" />
    </g>

    {/* Floating tiny droplet accent */}
    <path
      d="M142 40C142 40 147 47 147 50.5C147 53.2 144.8 55.5 142 55.5C139.2 55.5 137 53.2 137 50.5C137 47 142 40 142 40Z"
      fill="#DCEBE1"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Empty Sales / POS State: clean printed clinic receipt with a subtle botanical seal.
 */
export const EmptySalesIllustration: React.FC<{ className?: string }> = ({
  className = 'w-40 h-32',
}) => (
  <svg
    viewBox="0 0 180 140"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    {/* Organic tinted blobs */}
    <path
      d="M32 76C26 42 54 20 92 22C130 24 156 46 150 80C144 114 114 122 82 120C50 118 38 106 32 76Z"
      fill="#E6EDE8"
    />
    <path
      d="M108 78C118 62 142 58 150 74C158 90 146 112 126 114C106 116 98 94 108 78Z"
      fill="#B7E4C7"
      fillOpacity="0.48"
    />

    {/* Subtle offset receipt shadow */}
    <path
      d="M58 28H118V116L110 110L102 116L94 110L86 116L78 110L70 116L62 110L58 114V28Z"
      fill="#DCE5DF"
      fillOpacity="0.65"
    />

    {/* Crisp printed receipt */}
    <path
      d="M54 24H114V112L106 106L98 112L90 106L82 112L74 106L66 112L58 106L54 110V24Z"
      fill="#FFFFFF"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />

    {/* Receipt header bar */}
    <path d="M66 37H102" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M72 44H96" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.35" />

    {/* Dashed divider */}
    <path
      d="M64 53H104"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeDasharray="3 4"
      opacity="0.4"
    />

    {/* Receipt line items */}
    <path d="M64 64H88" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
    <path d="M94 64H104" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" />

    <path d="M64 75H84" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
    <path d="M94 75H104" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />

    <path d="M64 87H104" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.3" />

    {/* Total row */}
    <path d="M64 96H78" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M88 96H104" stroke="#173F26" strokeWidth="1.8" strokeLinecap="round" />

    {/* Botanical wax seal on bottom right corner */}
    <g transform="translate(116, 86)">
      <circle cx="0" cy="0" r="16" fill="#DCEBE1" stroke="#173F26" strokeWidth="1.5" />
      <circle cx="0" cy="0" r="12" stroke="#173F26" strokeWidth="1.2" opacity="0.28" />
      <path
        d="M-3 7C-1 1 2 -3 6 -7"
        stroke="#173F26"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M0 1C-5 0 -7 -4 -6 -8C-2 -7 1 -3 0 1Z"
        fill="#FFFFFF"
        stroke="#173F26"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M2 -2C5 -1 8 -3 8 -7C4 -7 2 -5 2 -2Z"
        fill="#B7E4C7"
        stroke="#173F26"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </g>
  </svg>
);

/**
 * Empty Visits State: calm prescription card with a tiny botanical accent.
 */
export const EmptyVisitsIllustration: React.FC<{ className?: string }> = ({
  className = 'w-32 h-24',
}) => (
  <svg
    viewBox="0 0 140 104"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M20 56C16 30 38 14 68 16C98 18 122 32 120 58C118 84 96 92 68 90C40 88 24 80 20 56Z"
      fill="#E6EDE8"
    />
    <rect
      x="38"
      y="20"
      width="64"
      height="64"
      rx="9"
      fill="#FFFFFF"
      stroke="#173F26"
      strokeWidth="1.5"
    />
    <path d="M50 36H88" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
    <path d="M50 48H80" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.35" />
    <path d="M50 59H74" stroke="#173F26" strokeWidth="1.5" strokeLinecap="round" opacity="0.35" />
    {/* Tiny leaf stamp */}
    <path
      d="M84 72C88 64 96 58 106 54C104 64 96 72 84 72Z"
      fill="#B7E4C7"
      stroke="#173F26"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);
