import Image from 'next/image';

export interface BrandLogoProps {
  alt?: string;
  align?: 'center' | 'left';
  className?: string;
  imageClassName?: string;
  priority?: boolean;
}

/**
 * Shared Lokala brand logo rendered from `apps/web/public/images/logo.webp`.
 * Uses an overflow-hidden wrapper with scale so transparent canvas padding does not inflate navbar height.
 */
export function BrandLogo({
  alt = 'Lokala',
  align = 'center',
  className = 'h-9 w-24 sm:h-11 sm:w-32 lg:h-12 lg:w-36',
  imageClassName = 'h-10 w-10 sm:h-12 sm:w-12 lg:h-14 lg:w-14 scale-[2.3]',
  priority = true,
}: BrandLogoProps) {
  const alignWrapperClass = align === 'left' ? 'justify-start' : 'justify-center';
  const alignImageClass = align === 'left' ? 'origin-left' : 'origin-center';

  return (
    <span
      className={`inline-flex shrink-0 items-center overflow-hidden ${alignWrapperClass} ${className}`.trim()}
    >
      <Image
        src="/images/logo.webp"
        alt={alt}
        width={732}
        height={732}
        priority={priority}
        sizes="192px"
        className={`shrink-0 object-contain ${alignImageClass} ${imageClassName}`.trim()}
      />
    </span>
  );
}
