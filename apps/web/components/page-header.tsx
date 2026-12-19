import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, description, eyebrow, actions }: PageHeaderProps) {
  return (
    <header className="sticky top-[61px] z-20 -mx-4 -mt-6 mb-5 border-b border-border/60 bg-background/95 px-4 py-3.5 shadow-sm backdrop-blur-sm sm:top-[67px] sm:-mx-6 sm:mb-6 sm:px-6 sm:py-4 lg:top-0 lg:-mx-8 lg:-mt-8 lg:mb-8 lg:flex lg:min-h-[84px] lg:items-center lg:px-8 lg:py-4">
      <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          {eyebrow}
          <h1 className="font-heading text-xl font-semibold leading-tight text-primary sm:text-[24px]">
            {title}
          </h1>
          {description && (
            <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </header>
  );
}
