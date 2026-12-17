import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'default' | 'outline' | 'inverted' | 'ghost';
export type ButtonSize = 'default' | 'sm' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default:
    'border-2 border-primary bg-primary text-primary-foreground hover:opacity-95',
  outline:
    'border-2 border-primary bg-transparent text-primary hover:bg-pill/60',
  inverted:
    'border-2 border-background bg-background text-primary hover:bg-muted',
  ghost:
    'border-2 border-transparent bg-transparent text-foreground hover:underline',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: 'min-h-[48px] px-6 text-base',
  sm: 'min-h-[42px] px-4 text-sm',
  lg: 'min-h-[52px] px-7 text-base',
};

export function buttonVariants({
  variant = 'default',
  size = 'default',
  className = '',
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return [
    'inline-flex items-center justify-center rounded-pill font-semibold transition-all duration-200 active:scale-[0.97] no-underline hover:no-underline disabled:pointer-events-none disabled:opacity-50',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  ]
    .filter(Boolean)
    .join(' ');
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  variant = 'default',
  size = 'default',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}

export interface ButtonLinkProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

export function ButtonLink({
  href,
  variant = 'default',
  size = 'default',
  className,
  children,
  ...props
}: ButtonLinkProps) {
  const classes = buttonVariants({ variant, size, className });

  if (href.startsWith('#') || href.startsWith('http://') || href.startsWith('https://')) {
    return (
      <a href={href} className={classes} {...props}>
        {children}
      </a>
    );
  }

  return (
    <Link href={href} className={classes} {...props}>
      {children}
    </Link>
  );
}
