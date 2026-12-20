'use client';

import React, { useMemo } from 'react';
import { generateQrMatrix } from '@/lib/qr';

interface CampaignQrCodeProps {
  url: string;
  size?: number;
  label?: string;
}

export default function CampaignQrCode({
  url,
  size = 164,
  label = 'QR code for public campaign link',
}: CampaignQrCodeProps) {
  const matrix = useMemo(() => generateQrMatrix(url), [url]);
  const count = matrix.length;
  const quietZone = 2;
  const total = count + quietZone * 2;

  return (
    <div className="inline-flex flex-col items-center justify-center rounded-xl border border-[#E2E8F0] bg-white p-3 shadow-2xs">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${total} ${total}`}
        role="img"
        aria-label={label}
        className="w-36 h-36 sm:w-40 sm:h-40 max-w-full"
        shapeRendering="crispEdges"
      >
        <rect x="0" y="0" width={total} height={total} fill="#FFFFFF" />
        {matrix.map((row, r) =>
          row.map((dark, c) =>
            dark ? (
              <rect
                key={`${r}-${c}`}
                x={c + quietZone}
                y={r + quietZone}
                width={1}
                height={1}
                fill="#0E1C31"
              />
            ) : null
          )
        )}
      </svg>
    </div>
  );
}
