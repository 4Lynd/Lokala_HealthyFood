import { Fragment } from 'react';
import Link from 'next/link';
import type { PublicMenuTodayResponse, SingleMenuResponse } from '@lokala/shared';
import { BrandLogo } from '@/components/brand-logo';
import { LandingHeaderAuthActions } from '@/components/landing-header-auth-actions';
import {
  HeroVisualFrame,
  HoverLift,
  Reveal,
  StaggerGrid,
  StaggerItem,
} from '@/components/motion/primitives';
import { PublicSingleMenusSection } from '@/components/public-single-menus-section';
import { SiteImage } from '@/components/site-image';
import { ButtonLink } from '@/components/ui/button';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import { siteContent } from '@/content/site';
import { formatDayOfWeek, formatRupiah, menuPhotoUrl } from '@/lib/format';

export const dynamic = 'force-dynamic';

const EMPTY_MENU_TODAY: PublicMenuTodayResponse = {
  packageId: null,
  packageName: null,
  todayDayOfWeek: 1,
  lunch: null,
  dinner: null,
  weeklyDays: [],
};

async function fetchPublicMenuToday(): Promise<PublicMenuTodayResponse> {
  const apiBase = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3001';
  try {
    const res = await fetch(`${apiBase}/api/v1/public/menu-today`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) {
      return EMPTY_MENU_TODAY;
    }
    return (await res.json()) as PublicMenuTodayResponse;
  } catch {
    return EMPTY_MENU_TODAY;
  }
}

async function fetchPublicSingleMenus(): Promise<SingleMenuResponse[]> {
  const apiBase = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3001';
  try {
    const res = await fetch(`${apiBase}/api/v1/public/menus`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) {
      return [];
    }
    return (await res.json()) as SingleMenuResponse[];
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const [menuToday, singleMenus] = await Promise.all([
    fetchPublicMenuToday(),
    fetchPublicSingleMenus(),
  ]);
  const {
    localBusinessJsonLd,
    header,
    hero,
    howItWorks,
    todayMenu,
    serviceArea,
    bottomCta,
    footer,
  } = siteContent;

  const serializedJsonLd = JSON.stringify(localBusinessJsonLd).replace(/</g, '\\u003c');

  return (
    <div className="min-h-screen bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializedJsonLd }}
      />

      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-pill focus:bg-primary focus:px-5 focus:py-3 focus:font-semibold focus:text-primary-foreground"
      >
        {header.skipToContentLabel}
      </a>

      <header className="sticky top-0 z-30 w-full border-b border-border/60 bg-background/95 shadow-sm backdrop-blur-sm">
        <div className="flex w-full items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-8 sm:py-4 lg:px-12">
          <Link
            href={header.brandHref}
            aria-label={header.brandName}
            className="inline-flex shrink-0 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <BrandLogo alt={header.brandName} align="left" />
          </Link>

          {/*<nav
            aria-label={header.navAriaLabel}
            className="order-3 flex w-full flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-3 text-[15px] font-medium text-foreground md:order-2 md:w-auto md:border-t-0 md:pt-0 lg:gap-x-7"
          >
            {header.navItems.map((item) => (
              <a key={item.href} href={item.href} className="py-1 hover:text-primary hover:underline">
                {item.label}
              </a>
            ))}
          </nav>*/}

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <LandingHeaderAuthActions />
          </div>
        </div>
      </header>

      <main id="konten-utama">
        {/* Hero */}
        <section className="grid w-full grid-cols-1 items-center gap-10 px-5 pb-16 pt-8 sm:px-8 md:pt-12 lg:grid-cols-12 lg:gap-14 lg:px-12 lg:pb-20 lg:pt-14">
          <div className="flex flex-col items-start gap-6 lg:col-span-7">
            <Reveal inView={false} delay={0.05} yOffset={16}>
              <Badge tone="pill">{hero.badge}</Badge>
            </Reveal>

            <Reveal inView={false} delay={0.15} yOffset={20}>
              <h1 className="font-heading text-[38px] font-semibold leading-[1.08] text-primary sm:text-5xl lg:text-[58px] lg:leading-[1.05]">
                {hero.title}
              </h1>
            </Reveal>

            <Reveal inView={false} delay={0.25} yOffset={20}>
              <p className="max-w-[520px] text-lg leading-relaxed text-muted-foreground sm:text-[19px]">
                {hero.description}
              </p>
            </Reveal>

            <Reveal inView={false} delay={0.35} yOffset={18} className="w-full sm:w-auto">
              <div className="flex w-full flex-wrap gap-3 sm:w-auto">
                <ButtonLink href={hero.primaryCta.href} variant="default" className="w-full sm:w-auto">
                  {hero.primaryCta.label}
                </ButtonLink>
                <ButtonLink href={hero.secondaryCta.href} variant="outline" className="w-full sm:w-auto">
                  {hero.secondaryCta.label}
                </ButtonLink>
              </div>
            </Reveal>

            <Reveal inView={false} delay={0.45} yOffset={16} className="w-full sm:w-auto">
              <dl className="grid w-full grid-cols-1 gap-4 pt-3 text-[15px] text-muted-foreground sm:w-auto sm:grid-cols-3 sm:gap-7">
                {hero.highlights.map((item) => (
                  <div key={item.strong}>
                    <dt className="font-semibold text-foreground">{item.strong}</dt>
                    <dd>{item.detail}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>

          <HeroVisualFrame className="lg:col-span-5">
            <SiteImage
              filename={hero.image.filename}
              alt={hero.image.alt}
              placeholderLabel={hero.image.placeholderLabel}
              aspect="hero"
              fit="contain"
              priority
              sizes="(max-width: 1024px) 100vw, 42vw"
            />
          </HeroVisualFrame>
        </section>

        {/* Cara kerjanya */}
        <section id={howItWorks.id} className="bg-muted px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <div className="flex w-full flex-col gap-9">
            <Reveal>
              <h2 className="font-heading text-3xl font-semibold text-primary sm:text-4xl lg:text-[40px]">
                {howItWorks.title}
              </h2>
            </Reveal>

            <StaggerGrid className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {howItWorks.steps.map((step) => (
                <StaggerItem key={step.stepNumber}>
                  <HoverLift className="h-full">
                    <Card className="h-full border border-transparent transition-colors hover:border-primary/20 hover:shadow-md">
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-base font-semibold text-accent-foreground transition-transform duration-300 group-hover:scale-105">
                        {step.stepNumber}
                      </span>
                      <CardTitle>{step.title}</CardTitle>
                      <CardDescription>{step.description}</CardDescription>
                    </Card>
                  </HoverLift>
                </StaggerItem>
              ))}
            </StaggerGrid>
          </div>
        </section>

        {/* Menu hari ini + Jadwal Senin-Sabtu */}
        <section id={todayMenu.id} className="px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <div className="flex w-full flex-col gap-10">
            <Reveal className="flex flex-col items-start gap-3">
              <Badge tone="pill">{todayMenu.badge}</Badge>
              <h2 className="font-heading text-3xl font-semibold text-primary sm:text-4xl lg:text-[40px]">
                {todayMenu.title}
              </h2>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                {todayMenu.subtitle}
              </p>
              <p className="text-sm text-muted-foreground">{todayMenu.dummyNotice}</p>
            </Reveal>

            <StaggerGrid className="grid grid-cols-1 gap-6 md:grid-cols-2" staggerDelay={0.14}>
              {todayMenu.dishes.map((dish) => {
                const dynamicDish =
                  dish.slot === 'LUNCH' ? menuToday.lunch : menuToday.dinner;
                const displayName = dynamicDish?.menuName ?? dish.menuName;
                const displayItems =
                  dynamicDish && dynamicDish.items.length > 0 ? dynamicDish.items : dish.items;
                const displayPriceLabel = dynamicDish
                  ? `${formatRupiah(dynamicDish.pricePerBox)} per box`
                  : dish.priceLabel;
                const displayNote = dynamicDish?.description ?? dish.caloriesNote;

                return (
                  <StaggerItem key={dish.slot}>
                    <HoverLift className="h-full">
                      <Card className="group h-full border border-border transition-shadow duration-300 hover:border-primary/30 hover:shadow-md">
                        <div className="overflow-hidden rounded-slot">
                          <div className="transition-transform duration-500 ease-out group-hover:scale-[1.03]">
                            <SiteImage
                              src={menuPhotoUrl(dynamicDish?.imagePath)}
                              filename={dish.image.filename}
                              alt={dynamicDish ? `${dish.slotBadge}: ${displayName}` : dish.image.alt}
                              placeholderLabel={dish.image.placeholderLabel}
                              aspect="wide"
                              sizes="(max-width: 768px) 100vw, 48vw"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <Badge tone="pill">{dish.slotBadge}</Badge>
                          <span className="text-sm font-medium text-muted-foreground">
                            {dish.deliveryWindow}
                          </span>
                        </div>

                        <CardTitle className="text-2xl">{displayName}</CardTitle>

                        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground sm:text-base">
                          {displayItems.map((menuItem) => (
                            <li key={menuItem}>{menuItem}</li>
                          ))}
                        </ul>

                        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                          <div>
                            <p className="text-base font-semibold text-primary">{displayPriceLabel}</p>
                            <p className="text-xs text-muted-foreground">{displayNote}</p>
                          </div>
                          <ButtonLink href={dish.cta.href} variant="outline" size="sm">
                            {dish.cta.label}
                          </ButtonLink>
                        </div>
                      </Card>
                    </HoverLift>
                  </StaggerItem>
                );
              })}
            </StaggerGrid>

            <div className="flex flex-col gap-5 pt-2">
              <Reveal>
                <h3 className="font-heading text-2xl font-semibold text-primary sm:text-[28px]">
                  {todayMenu.weeklyScheduleTitle}
                </h3>
              </Reveal>

              <StaggerGrid
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                staggerDelay={0.09}
              >
                {(menuToday.weeklyDays.length > 0
                  ? menuToday.weeklyDays.map((day) => ({
                      dayName: formatDayOfWeek(day.dayOfWeek),
                      lunchLabel: 'Siang',
                      lunchMenu: day.lunchMenu ?? 'Belum tersedia',
                      dinnerLabel: 'Malam',
                      dinnerMenu: day.dinnerMenu ?? 'Belum tersedia',
                    }))
                  : todayMenu.weeklyDays
                ).map((day) => (
                  <StaggerItem key={day.dayName}>
                    <HoverLift className="h-full">
                      <Card className="h-full border border-border p-5 transition-colors duration-200 hover:border-primary/35 hover:shadow-sm sm:p-6">
                        <h4 className="font-heading text-[22px] font-semibold text-card-foreground">
                          {day.dayName}
                        </h4>
                        <div className="space-y-1.5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                          <p>
                            <strong className="font-semibold text-foreground">{day.lunchLabel}:</strong>{' '}
                            {day.lunchMenu}
                          </p>
                          <p>
                            <strong className="font-semibold text-foreground">{day.dinnerLabel}:</strong>{' '}
                            {day.dinnerMenu}
                          </p>
                        </div>
                      </Card>
                    </HoverLift>
                  </StaggerItem>
                ))}
              </StaggerGrid>
            </div>
          </div>
        </section>

        {/* Menu Makanan Lainnya (dari Menu Makanan Sekali Pesan) */}
        <PublicSingleMenusSection menus={singleMenus} />

        {/* Area layanan Surakarta */}
        <section
          id={serviceArea.id}
          className="bg-primary px-5 py-16 text-background sm:px-8 lg:px-12 lg:py-[88px]"
        >
          <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <Reveal className="flex flex-col items-start gap-4 lg:col-span-6">
              <h2 className="font-heading text-3xl font-semibold text-background sm:text-4xl lg:text-[40px]">
                {serviceArea.title}
              </h2>
              <p className="text-base leading-relaxed text-background/95 sm:text-lg">
                {serviceArea.description}
              </p>
              <div className="pt-2">
                <ButtonLink href={serviceArea.cta.href} variant="inverted">
                  {serviceArea.cta.label}
                </ButtonLink>
              </div>
            </Reveal>

            <Reveal delay={0.18} className="lg:col-span-6">
              <div className="aspect-[16/10] w-full overflow-hidden rounded-slot border border-background/20 bg-slot-dark shadow-lg">
                <iframe
                  title={serviceArea.image.alt}
                  src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d4024.0708211415986!2d110.7759291309713!3d-7.581643439630575!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x2e7a15a27d539467%3A0x1cf1231c2533290c!2sLoKala%20Healthy%20Food!5e0!3m2!1sid!2sid!4v1797496589356!5m2!1sid!2sid"
                  className="h-full w-full border-0"
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            </Reveal>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="px-5 py-16 text-center sm:px-8 lg:px-12 lg:py-[88px]">
          <Reveal className="mx-auto flex max-w-[640px] flex-col items-center gap-5">
            <h2 className="font-heading text-3xl font-semibold text-primary sm:text-4xl lg:text-[40px]">
              {bottomCta.title}
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
              {bottomCta.description}
            </p>
            <div className="flex w-full flex-wrap items-center justify-center gap-3 pt-1 sm:w-auto">
              <ButtonLink href={bottomCta.primaryCta.href} variant="default" className="w-full sm:w-auto">
                {bottomCta.primaryCta.label}
              </ButtonLink>
              <ButtonLink href={bottomCta.secondaryCta.href} variant="outline" className="w-full sm:w-auto">
                {bottomCta.secondaryCta.label}
              </ButtonLink>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-border px-5 py-8 text-sm text-muted-foreground sm:px-8 lg:px-12">
        <div className="flex w-full flex-wrap items-center justify-between gap-4">
          <p className="font-medium text-foreground">{footer.brandLocation}</p>
          <p>{footer.contactText}</p>
          <nav aria-label={footer.navAriaLabel} className="flex flex-wrap items-center gap-3">
            {footer.links.map((item, idx) => (
              <Fragment key={item.href}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <Link href={item.href} className="font-medium text-foreground hover:text-primary hover:underline">
                  {item.label}
                </Link>
              </Fragment>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
