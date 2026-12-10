import type { HTMLAttributes } from 'react';

function joinClasses(...parts: Array<string | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={joinClasses(
        'flex flex-col gap-3 rounded-card bg-card p-6 text-card-foreground sm:p-7',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={joinClasses('flex flex-col gap-2', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={joinClasses('font-heading text-2xl font-semibold text-card-foreground', className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={joinClasses('text-base leading-relaxed text-muted-foreground', className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={joinClasses('flex flex-col gap-3', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={joinClasses('mt-auto flex flex-wrap items-center gap-3 pt-2', className)}
      {...props}
    />
  );
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: 'pill' | 'accent';
}

export function Badge({ tone = 'pill', className, ...props }: BadgeProps) {
  const toneClass =
    tone === 'accent'
      ? 'bg-accent text-accent-foreground font-semibold'
      : 'bg-pill text-pill-foreground font-medium';

  return (
    <span
      className={joinClasses(
        'inline-flex items-center rounded-pill px-4 py-2 text-sm',
        toneClass,
        className,
      )}
      {...props}
    />
  );
}
