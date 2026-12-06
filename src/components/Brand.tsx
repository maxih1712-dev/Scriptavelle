import { BRAND } from '../branding/brand';
import { MARK_S_PATH, MARK_S_TRANSFORM } from '../branding/mark';

/** Bildmarke: kursives „S“ auf einer Heftlinie, roter Tintenpunkt. */
export function BrandMark({ size = 28, mono = false }: { size?: number; mono?: boolean }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false">
      <rect width="48" height="48" rx="12" fill={mono ? 'currentColor' : 'var(--brand-ink, #1f2d78)'} />
      <path d="M8 38.6h32" stroke="#f7f4ee" strokeOpacity="0.35" strokeWidth="1.2" strokeLinecap="round" />
      <path transform={MARK_S_TRANSFORM} d={MARK_S_PATH} fill="#f7f4ee" />
      {!mono && <circle cx="34.6" cy="38.6" r="1.9" fill="#e0646d" />}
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
