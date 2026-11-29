import Link from 'next/link';
import { cn } from '../../lib/utils';

export type BrandLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type BrandLogoVariant = 'icon' | 'wordmark' | 'full';

export interface BrandLogoProps {
  size?: BrandLogoSize;
  variant?: BrandLogoVariant;
  theme?: 'light' | 'dark' | 'auto';
  /** Overrides the variant's wordmark visibility; a hidden name leaves the icon. */
  showName?: boolean;
  homeLink?: boolean;
  className?: string;
  /** Accessible group name. An empty value makes an unlinked logo decorative. */
  alt?: string;
  priority?: boolean;
}

const sizes = {
  xs: { pixels: 24, classes: '[--brand-icon-size:1.5rem] [--brand-name-size:0.875rem] gap-1.5' },
  sm: { pixels: 32, classes: '[--brand-icon-size:2rem] [--brand-name-size:1rem] gap-2' },
  md: { pixels: 40, classes: '[--brand-icon-size:2.5rem] [--brand-name-size:1.25rem] gap-2.5' },
  lg: { pixels: 64, classes: '[--brand-icon-size:4rem] [--brand-name-size:1.75rem] gap-3' },
  xl: { pixels: 88, classes: '[--brand-icon-size:5.5rem] [--brand-name-size:2.25rem] gap-4' },
} as const;

const textThemes = {
  auto: 'text-text-primary',
  light: 'text-[#18181b]',
  dark: 'text-[#f4f4f5]',
} as const;

/** The official symbol is a single, unchanged local SVG in every presentation. */
export default function BrandLogo({
  size = 'md', variant = 'full', theme = 'auto', showName,
  homeLink = false, className, alt = 'ATHLIX', priority = false,
}: BrandLogoProps) {
  const presentation = showName === false ? 'icon' : showName === true && variant === 'icon' ? 'full' : variant;
  const label = alt.trim();
  const classes = cn('inline-flex w-fit max-w-full shrink-0 items-center align-middle', sizes[size].classes, textThemes[theme],
    homeLink && 'rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent', className);
  const content = <>
    {/* A tiny, fixed-size SVG needs no raster optimizer or image client runtime. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {presentation !== 'wordmark' && <img
      src="/branding/brand-logo.svg"
      width={sizes[size].pixels}
      height={sizes[size].pixels}
      alt=""
      aria-hidden="true"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      className="h-[var(--brand-icon-size)] w-[var(--brand-icon-size)] shrink-0 object-contain"
    />}
    {presentation !== 'icon' && <span aria-hidden="true" className="font-display text-[length:var(--brand-name-size)] font-extrabold leading-none tracking-[0.06em]">ATHLIX</span>}
  </>;

  if (homeLink) return <Link href="/" aria-label={`${label || 'ATHLIX'} home`} className={classes} data-brand-logo={presentation} data-brand-size={size}>{content}</Link>;
  return <span role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true}
    className={classes} data-brand-logo={presentation} data-brand-size={size}>{content}</span>;
}
