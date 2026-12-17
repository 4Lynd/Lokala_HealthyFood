'use client';

import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { SingleMenuResponse } from '@lokala/shared';
import { LOKALA_EASE, Reveal, SPRING_GENTLE } from '@/components/motion/primitives';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { formatRupiah, menuPhotoUrl } from '@/lib/format';

export interface PublicSingleMenusSectionProps {
  menus: SingleMenuResponse[];
}

export function PublicSingleMenusSection({ menus }: PublicSingleMenusSectionProps) {
  const [showAll, setShowAll] = useState(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = carouselRef.current;
    if (!el) return;
    const distance = Math.max(300, Math.round(el.clientWidth * 0.75));
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section id="menu-lainnya" className="bg-muted px-5 py-16 sm:px-8 lg:px-12 lg:py-[88px]">
      <div className="flex w-full flex-col gap-9">
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-3">
            <h2 className="font-heading text-3xl font-semibold text-primary sm:text-4xl lg:text-[40px]">
              Menu Makanan Lainnya
            </h2>
            <p className="text-lg text-muted-foreground">
              Menu satuan sekali pesan yang bisa kamu pilih per tanggal dan sesi.
            </p>
          </div>

          {menus.length > 1 && !showAll && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => scrollByAmount('left')}
                aria-label="Geser menu ke kiri"
              >
                ←
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => scrollByAmount('right')}
                aria-label="Geser menu ke kanan"
              >
                →
              </Button>
            </div>
          )}
        </Reveal>

        {menus.length === 0 ? (
          <Card className="border border-border">
            <CardHeader>
              <CardTitle className="text-2xl">Belum ada menu satuan tersedia</CardTitle>
              <CardDescription>
                Menu makanan sekali pesan sedang disiapkan oleh dapur Lokala. Kamu tetap bisa
                memilih paket langganan mingguan kami.
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <ButtonLink href="/packages" variant="default">
                Lihat paket mingguan
              </ButtonLink>
            </CardFooter>
          </Card>
        ) : (
          <>
            <div
              ref={carouselRef}
              className={
                showAll
                  ? 'grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3'
                  : 'flex snap-x snap-mandatory gap-6 overflow-x-auto pb-3'
              }
            >
              {menus.map((menu, index) => {
                const photoSrc = menuPhotoUrl(menu.imagePath);
                return (
                  <motion.div
                    key={menu.id}
                    layout
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.12 }}
                    transition={{
                      layout: SPRING_GENTLE,
                      duration: 0.68,
                      delay: Math.min(index * 0.1, 0.45),
                      ease: LOKALA_EASE,
                    }}
                    whileHover={{ y: -4, transition: { duration: 0.34, ease: LOKALA_EASE } }}
                    className={showAll ? 'w-full' : 'w-[300px] shrink-0 snap-start sm:w-[340px]'}
                  >
                    <Card className="group h-full w-full border border-border transition-shadow duration-300 hover:border-primary/30 hover:shadow-md">
                      {photoSrc ? (
                        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-slot">
                          <img
                            src={photoSrc}
                            alt={menu.name}
                            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                          />
                        </div>
                      ) : (
                        <div className="flex aspect-[16/10] w-full items-center justify-center rounded-slot border border-primary/15 bg-slot p-6 text-center text-sm font-medium text-slot-foreground">
                          <span className="rounded-2xl border border-dashed border-current/35 px-4 py-2">
                            Foto {menu.name}
                          </span>
                        </div>
                      )}

                      <CardHeader className="pt-1">
                        <CardTitle className="text-[24px] sm:text-[26px]">{menu.name}</CardTitle>
                        <CardDescription>
                          {menu.description ??
                            'Menu satuan segar dimasak di hari pengantaran sesuai sesi pilihanmu.'}
                        </CardDescription>
                      </CardHeader>

                      <p className="text-base font-semibold text-primary">
                        {formatRupiah(menu.price)} per box
                      </p>

                      <CardFooter className="mt-auto">
                        <ButtonLink href={`/menus/${menu.id}`} variant="default">
                          Pesan sekarang
                        </ButtonLink>
                      </CardFooter>
                    </Card>
                  </motion.div>
                );
              })}
            </div>

            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAll((prev) => !prev)}
              >
                {showAll ? 'Tampilkan lebih ringkas' : `Lihat semuanya (${menus.length})`}
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
