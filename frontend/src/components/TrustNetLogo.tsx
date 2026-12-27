import React from 'react';

interface TrustNetLogoProps {
  size?: number;
  className?: string;
  framed?: boolean;
}

/**
 * Official geometric TrustNet isometric yellow-and-black cube emblem.
 * Shared across header branding, sign-in, Trust Passports, loading states, and mission reports.
 */
export const TrustNetLogo: React.FC<TrustNetLogoProps> = ({
  size = 38,
  className = '',
  framed = false,
}) => {
  if (framed) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex shrink-0 items-center justify-center border-[3px] border-[#0A0A0A] bg-[#F5FF00] shadow-[3px_3px_0px_#0A0A0A] ${className}`}
      >
        <TrustNetLogo size={Math.round(size * 0.72)} framed={false} />
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* Top isometric diamond face */}
      <polygon
        points="32,6 56,19 32,32 8,19"
        fill="#F5FF00"
        stroke="#0A0A0A"
        strokeWidth="4.2"
        strokeLinejoin="round"
      />
      {/* Left isometric face */}
      <polygon
        points="8,19 32,32 32,58 8,45"
        fill="#E9EE00"
        stroke="#0A0A0A"
        strokeWidth="4.2"
        strokeLinejoin="round"
      />
      {/* Right isometric face */}
      <polygon
        points="32,32 56,19 56,45 32,58"
        fill="#F5FF00"
        stroke="#0A0A0A"
        strokeWidth="4.2"
        strokeLinejoin="round"
      />
      {/* Signature isometric dot-bar markings on front-left and front-right faces */}
      <rect x="16.5" y="30" width="5.2" height="10.5" rx="2.4" fill="#0A0A0A" />
      <rect x="42.3" y="30" width="5.2" height="10.5" rx="2.4" fill="#0A0A0A" />
    </svg>
  );
};

/**
 * Draws the identical official TrustNet cube emblem onto a Canvas 2D context
 * for Three.js HQ plaques, flags, and collaboration core surfaces.
 */
export function drawTrustNetCube(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
): void {
  const dx = r * 0.866;
  const dy = r * 0.48;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, r * 0.14);
  ctx.strokeStyle = '#0A0A0A';

  // Top face
  ctx.fillStyle = '#F5FF00';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.96);
  ctx.lineTo(cx + dx, cy - dy);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx - dx, cy - dy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Left face
  ctx.fillStyle = '#E6EB00';
  ctx.beginPath();
  ctx.moveTo(cx - dx, cy - dy);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx, cy + r * 0.96);
  ctx.lineTo(cx - dx, cy + dy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Right face
  ctx.fillStyle = '#F5FF00';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + dx, cy - dy);
  ctx.lineTo(cx + dx, cy + dy);
  ctx.lineTo(cx, cy + r * 0.96);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Two signature vertical pill markings
  ctx.fillStyle = '#0A0A0A';
  const pw = r * 0.18;
  const ph = r * 0.36;
  ctx.beginPath();
  ctx.roundRect(cx - dx * 0.52 - pw / 2, cy - r * 0.02, pw, ph, pw / 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(cx + dx * 0.52 - pw / 2, cy - r * 0.02, pw, ph, pw / 2);
  ctx.fill();
  ctx.restore();
}
