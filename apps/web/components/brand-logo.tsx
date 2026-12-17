import Image from 'next/image';

export interface BrandLogoProps {
  alt?: string;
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
  className = 'h-12 w-36 sm:h-14 sm:w-40',
  imageClassName = 'h-14 w-14 sm:h-16 sm:w-16 scale-[2.4]',
  priority = true,
}: BrandLogoProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`.trim()}
    >
      <Image
        src="/images/logo.webp"
        alt={alt}
        width={732}
        height={732}
        priority={priority}
        sizes="192px"
        className={`shrink-0 object-contain ${imageClassName}`.trim()}
      />
    </span>
  );
}
