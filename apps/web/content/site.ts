export interface NavItem {
  label: string;
  href: string;
}

export interface ActionLink {
  label: string;
  href: string;
}

export interface ImageConfig {
  filename: string;
  alt: string;
  placeholderLabel: string;
}

export interface HeroHighlight {
  strong: string;
  detail: string;
}

export interface HowItWorksStep {
  stepNumber: string;
  title: string;
  description: string;
}

export interface MealSessionCard {
  id: 'LUNCH' | 'DINNER';
  title: string;
  description: string;
  priceLabel: string;
  cta: ActionLink;
  image: ImageConfig;
}

export interface TodayMenuDish {
  slot: 'LUNCH' | 'DINNER';
  slotBadge: string;
  deliveryWindow: string;
  menuName: string;
  items: string[];
  priceLabel: string;
  caloriesNote: string;
  cta: ActionLink;
  image: ImageConfig;
}

export interface WeeklyMenuDay {
  dayName: string;
  lunchLabel: string;
  lunchMenu: string;
  dinnerLabel: string;
  dinnerMenu: string;
}

export interface SiteContent {
  seo: {
    siteUrl: string;
    siteName: string;
    title: string;
    titleTemplate: string;
    description: string;
    locale: string;
  };
  localBusinessJsonLd: {
    '@context': 'https://schema.org';
    '@type': 'FoodEstablishment';
    name: string;
    description: string;
    url: string;
    telephone: string;
    servesCuisine: string;
    priceRange: string;
    address: {
      '@type': 'PostalAddress';
      streetAddress: string;
      addressLocality: string;
      addressRegion: string;
      postalCode: string;
      addressCountry: 'ID';
    };
    geo: {
      '@type': 'GeoCoordinates';
      latitude: number;
      longitude: number;
    };
    areaServed: {
      '@type': 'City';
      name: string;
    };
    openingHoursSpecification: Array<{
      '@type': 'OpeningHoursSpecification';
      dayOfWeek: string[];
      opens: string;
      closes: string;
    }>;
  };
  header: {
    skipToContentLabel: string;
    brandName: string;
    brandHref: string;
    navAriaLabel: string;
    navItems: NavItem[];
    loginLink: ActionLink;
    registerLink: ActionLink;
  };
  hero: {
    badge: string;
    title: string;
    description: string;
    primaryCta: ActionLink;
    secondaryCta: ActionLink;
    highlights: HeroHighlight[];
    image: ImageConfig;
  };
  howItWorks: {
    id: string;
    title: string;
    steps: HowItWorksStep[];
  };
  sessions: {
    id: string;
    title: string;
    subtitle: string;
    cards: MealSessionCard[];
  };
  todayMenu: {
    id: string;
    badge: string;
    title: string;
    subtitle: string;
    dummyNotice: string;
    dishes: TodayMenuDish[];
    weeklyScheduleTitle: string;
    weeklyDays: WeeklyMenuDay[];
  };
  serviceArea: {
    id: string;
    title: string;
    description: string;
    cta: ActionLink;
    image: ImageConfig;
  };
  bottomCta: {
    title: string;
    description: string;
    primaryCta: ActionLink;
    secondaryCta: ActionLink;
  };
  footer: {
    brandLocation: string;
    contactText: string;
    navAriaLabel: string;
    links: NavItem[];
  };
}

const DEFAULT_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://lokala.id';

/**
 * Single source of copy and dummy data for the Lokala landing page.
 * Recommended future SSR endpoint for `todayMenu`: GET /api/v1/public/menu-today
 */
export const siteContent: SiteContent = {
  seo: {
    siteUrl: DEFAULT_SITE_URL,
    siteName: 'Lokala',
    title: 'Lokala — Katering Sehat Langganan Mingguan Surakarta',
    titleTemplate: '%s | Lokala Surakarta',
    description:
      'Katering sehat langganan mingguan di Surakarta (Solo). Pilih paket makan siang atau makan malam Senin sampai Sabtu, dimasak segar dan diantar di hari yang sama.',
    locale: 'id_ID',
  },
  localBusinessJsonLd: {
    '@context': 'https://schema.org',
    '@type': 'FoodEstablishment',
    name: 'Lokala',
    description:
      'Layanan langganan katering sehat mingguan di Surakarta dengan dua sesi pengantaran harian (makan siang dan makan malam), Senin sampai Sabtu.',
    url: DEFAULT_SITE_URL,
    telephone: '+62-812-2700-5710',
    servesCuisine: 'Makanan Sehat',
    priceRange: 'Rp40.000 - Rp55.000',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Jl. Slamet Riyadi, Laweyan',
      addressLocality: 'Surakarta',
      addressRegion: 'Jawa Tengah',
      postalCode: '57141',
      addressCountry: 'ID',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: -7.5666,
      longitude: 110.8282,
    },
    areaServed: {
      '@type': 'City',
      name: 'Surakarta',
    },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: [
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday',
        ],
        opens: '08:00',
        closes: '18:00',
      },
    ],
  },
  header: {
    skipToContentLabel: 'Langsung ke konten utama',
    brandName: 'Lokala',
    brandHref: '/',
    navAriaLabel: 'Navigasi halaman utama',
    navItems: [
      { label: 'Cara kerja', href: '#cara' },
      { label: 'Sesi makan', href: '#sesi' },
      { label: 'Menu hari ini', href: '#menu' },
      { label: 'Area layanan', href: '#area' },
    ],
    loginLink: { label: 'Masuk', href: '/login' },
    registerLink: { label: 'Daftar', href: '/register' },
  },
  hero: {
    badge: 'Katering sehat langganan mingguan di Surakarta',
    title: 'Makan sehat tiap hari, diantar sampai depan pintu.',
    description:
      'Pilih paket mingguan, tentukan sesi makan siang atau makan malam, lalu kami masak segar dan antar di hari yang sama.',
    primaryCta: { label: 'Pesan paket mingguan', href: '/packages' },
    secondaryCta: { label: 'Lihat menu hari ini', href: '#menu' },
    highlights: [
      { strong: 'Senin sampai Sabtu', detail: 'buka 6 hari' },
      { strong: '2 sesi per hari', detail: 'siang dan malam' },
      { strong: 'Gratis ongkir', detail: 'dalam 10 km dari dapur' },
    ],
    image: {
      filename: 'hero-paket-sehat.jpg',
      alt: 'Kotak paket makan sehat mingguan Lokala berisi nasi merah, dada ayam panggang rempah, dan sayuran segar',
      placeholderLabel: 'Foto utama: paket makan sehat',
    },
  },
  howItWorks: {
    id: 'cara',
    title: 'Cara kerjanya',
    steps: [
      {
        stepNumber: '1',
        title: 'Pilih paket mingguan',
        description:
          'Lihat menu Senin sampai Sabtu, lalu pilih hari, sesi makan, dan jumlah box yang kamu mau.',
      },
      {
        stepNumber: '2',
        title: 'Atur alamat dan bayar',
        description:
          'Tentukan titik alamat di Google Maps wilayah Surakarta, cek ongkir dan total, lalu bayar lewat QRIS atau virtual account.',
      },
      {
        stepNumber: '3',
        title: 'Terima di hari yang sama',
        description:
          'Chef memasak di hari pengantaran sesuai catatanmu, dan kurir mengantar tepat pada jendela jam sesi pilihanmu.',
      },
    ],
  },
  sessions: {
    id: 'sesi',
    title: 'Dua sesi setiap hari',
    subtitle: 'Ambil salah satu, atau dua-duanya di hari yang sama.',
    cards: [
      {
        id: 'LUNCH',
        title: 'Makan siang',
        description: 'Dimasak pagi pukul 08.00–10.00 WIB, diantar pukul 10.00 sampai 12.00 WIB.',
        priceLabel: 'Mulai Rp40.000 per box',
        cta: { label: 'Pilih makan siang', href: '/packages?slot=LUNCH' },
        image: {
          filename: 'sesi-makan-siang.jpg',
          alt: 'Sajian makan siang sehat Lokala yang dimasak pagi dan siap diantar pukul 10.00 WIB',
          placeholderLabel: 'Foto makan siang',
        },
      },
      {
        id: 'DINNER',
        title: 'Makan sore / malam',
        description: 'Dimasak siang pukul 13.00–15.00 WIB, diantar pukul 15.00 sampai 18.00 WIB.',
        priceLabel: 'Mulai Rp50.000 per box',
        cta: { label: 'Pilih makan malam', href: '/packages?slot=DINNER' },
        image: {
          filename: 'sesi-makan-malam.jpg',
          alt: 'Sajian makan sore dan malam sehat Lokala yang dimasak siang dan diantar mulai pukul 15.00 WIB',
          placeholderLabel: 'Foto makan sore atau malam',
        },
      },
    ],
  },
  todayMenu: {
    id: 'menu',
    badge: 'Contoh menu harian segar',
    title: 'Menu hari ini',
    subtitle:
      'Setiap box sudah mencakup karbohidrat kompleks, protein utama, pendamping nabati, dan sayuran segar tanpa pengawet.',
    dummyNotice:
      'Contoh sajian harian dari dapur Lokala Surakarta. Kamu bisa menambahkan catatan per sesi seperti "tanpa sambal" saat memesan.',
    dishes: [
      {
        slot: 'LUNCH',
        slotBadge: 'Sesi Makan Siang',
        deliveryWindow: 'Antar 10.00–12.00 WIB',
        menuName: 'Ayam Panggang Rempah Kemangi & Nasi Merah',
        items: [
          'Nasi merah organik pulen',
          'Dada ayam panggang bumbu kemangi lemon',
          'Tahu kukus jamur tiram',
          'Tumis buncis wortel bawang putih',
        ],
        priceLabel: 'Rp42.000 per box',
        caloriesNote: 'Seimbang protein tinggi & rendah minyak',
        cta: { label: 'Pesan sesi siang', href: '/packages?slot=LUNCH' },
        image: {
          filename: 'menu-hari-ini-siang.jpg',
          alt: 'Menu hari ini sesi siang: Ayam Panggang Rempah Kemangi dengan nasi merah dan tumis buncis wortel',
          placeholderLabel: 'Foto menu siang hari ini',
        },
      },
      {
        slot: 'DINNER',
        slotBadge: 'Sesi Makan Malam',
        deliveryWindow: 'Antar 15.00–18.00 WIB',
        menuName: 'Ikan Dori Bakar Sambal Matah & Kentang Panggang',
        items: [
          'Kentang baby panggang rosemary',
          'Fillet dori bakar jeruk nipis',
          'Tempe bacem panggang rendah gula',
          'Sayur bening bayam jagung manis',
        ],
        priceLabel: 'Rp52.000 per box',
        caloriesNote: 'Ringan dicerna untuk makan sore atau malam',
        cta: { label: 'Pesan sesi malam', href: '/packages?slot=DINNER' },
        image: {
          filename: 'menu-hari-ini-malam.jpg',
          alt: 'Menu hari ini sesi malam: Ikan Dori Bakar dengan kentang panggang dan sayur bening bayam',
          placeholderLabel: 'Foto menu malam hari ini',
        },
      },
    ],
    weeklyScheduleTitle: 'Jadwal menu Senin sampai Sabtu',
    weeklyDays: [
      {
        dayName: 'Senin',
        lunchLabel: 'Siang',
        lunchMenu: 'Ayam Panggang Kemangi & Nasi Merah',
        dinnerLabel: 'Malam',
        dinnerMenu: 'Ikan Dori Bakar & Kentang Panggang',
      },
      {
        dayName: 'Selasa',
        lunchLabel: 'Siang',
        lunchMenu: 'Sapi Lada Hitam Rendah Minyak & Nasi Cokelat',
        dinnerLabel: 'Malam',
        dinnerMenu: 'Ayam Kukus Jahe Wijen & Brokoli Bawang Putih',
      },
      {
        dayName: 'Rabu',
        lunchLabel: 'Siang',
        lunchMenu: 'Pepes Ikan Patin Kemangi & Sayur Asem Segar',
        dinnerLabel: 'Malam',
        dinnerMenu: 'Bola Daging Sapi Panggang & Puree Labu Kuning',
      },
      {
        dayName: 'Kamis',
        lunchLabel: 'Siang',
        lunchMenu: 'Ayam Bakar Kunyit Lengkuas & Urap Sayur Kukus',
        dinnerLabel: 'Malam',
        dinnerMenu: 'Kakap Asam Manis Nanas & Pokcoy Bawang Putih',
      },
      {
        dayName: 'Jumat',
        lunchLabel: 'Siang',
        lunchMenu: 'Empal Gepuk Panggang & Sup Kacang Merah',
        dinnerLabel: 'Malam',
        dinnerMenu: 'Dada Ayam Teriyaki Jahe & Tumis Edamame Jagung',
      },
      {
        dayName: 'Sabtu',
        lunchLabel: 'Siang',
        lunchMenu: 'Nasi Liwet Sehat Solo Beras Merah & Ayam Suwir',
        dinnerLabel: 'Malam',
        dinnerMenu: 'Tuna Bakar Bumbu Kuning & Capcay Kuah Bening',
      },
    ],
  },
  serviceArea: {
    id: 'area',
    title: 'Diantar di Surakarta',
    description:
      'Gratis ongkir untuk alamat dalam 10 km dari dapur kami di Surakarta. Di luar jarak itu, ongkir dihitung per km dan selalu tampil jelas sebelum kamu membayar.',
    cta: { label: 'Cek alamatku', href: '/address' },
    image: {
      filename: 'peta-layanan-surakarta.jpg',
      alt: 'Peta jangkauan layanan pengantaran katering sehat Lokala di Kota Surakarta dan sekitarnya',
      placeholderLabel: 'Peta area layanan Surakarta',
    },
  },
  bottomCta: {
    title: 'Mulai paket mingguan pertamamu',
    description:
      'Daftar dalam satu menit, tentukan titik alamatmu di peta, pilih menu, dan makan sehat besok.',
    primaryCta: { label: 'Daftar sekarang', href: '/register' },
    secondaryCta: { label: 'Masuk ke akun', href: '/login' },
  },
  footer: {
    brandLocation: 'Lokala, Surakarta',
    contactText: 'WhatsApp: +62 812-2700-5710 (Senin–Sabtu, 07.30–18.00 WIB)',
    navAriaLabel: 'Tautan kaki halaman',
    links: [
      { label: 'Masuk', href: '/login' },
      { label: 'Daftar', href: '/register' },
      { label: 'Paket', href: '/packages' },
      { label: 'Pesanan', href: '/orders' },
    ],
  },
};
