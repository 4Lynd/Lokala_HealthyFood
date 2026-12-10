import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, description, eyebrow, actions }: PageHeaderProps) {
  return (
    <header className="sticky top-[67px] z-20 -mx-4 -mt-6 mb-6 border-b border-border/60 bg-background/95 px-4 py-4 shadow-sm backdrop-blur-sm sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:-mt-8 lg:mb-8 lg:px-10 lg:py-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow}
          <h1 className="font-heading text-2xl font-semibold text-primary sm:text-3xl">{title}</h1>
          {description && (
            <p className="mt-1 text-sm text-muted-foreground sm:text-[15px]">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-end gap-2.5">{actions}</div>}
      </div>
    </header>
  );
}
