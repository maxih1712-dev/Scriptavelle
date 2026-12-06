import { BRAND } from '../branding/brand';

/** Bildmarke: eine Feder-Schleife auf einer Papierlinie. */
export function BrandMark({ size = 28, mono = false }: { size?: number; mono?: boolean }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false">
      <rect width="48" height="48" rx="12" fill={mono ? 'currentColor' : 'var(--brand-ink, #1f2d78)'} />
      <path d="M9 36.5h30" stroke="#ffffff" strokeOpacity="0.32" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M31.5 13.2c-2.6-2.4-7.1-2.9-10-1-3.3 2.1-3.2 6.2.2 8 3.2 1.7 8.4 2.2 9.6 5.6 1.3 3.8-2.6 7-7.4 7-3.4 0-6-1.3-7.6-3.3"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16.2" cy="29.4" r="2.1" fill="#ffffff" />
    </svg>
  );
}

export function BrandLogo({ size = 28, sub = false }: { size?: number; sub?: boolean | string }) {
  return (
    <span className="brand-logo">
      <BrandMark size={size} />
      <span className="brand-text">
        <span className="brand-name">{BRAND.product}</span>
        {sub && <span className="brand-sub">{typeof sub === 'string' ? sub : `by ${BRAND.studio}`}</span>}
      </span>
    </span>
  );
}
