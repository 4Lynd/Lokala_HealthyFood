import Link from 'next/link';
import { GoogleAuthButton } from '@/components/google-auth-button';

export default function RegisterPage() {
  return (
    <div className="mx-auto max-w-md rounded-card border border-border bg-card p-6 shadow-sm sm:p-8">
      <h1 className="font-heading text-2xl font-semibold text-primary sm:text-3xl">
        Daftar Pelanggan Lokala
      </h1>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        Daftar lebih cepat dan aman menggunakan akun Google Anda.
      </p>

      <div className="mt-6">
        <GoogleAuthButton label="Daftar dengan Google" />
      </div>

      <ol className="mt-6 space-y-2.5 rounded-2xl border border-border bg-background/60 p-4 text-sm text-muted-foreground">
        <li>
          <span className="font-semibold text-foreground">1. Verifikasi Google:</span> Masuk dengan
          akun Google Anda tanpa perlu membuat sandi baru.
        </li>
        <li>
          <span className="font-semibold text-foreground">2. Lengkapi Data Diri:</span> Isi nama,
          tanggal lahir, jenis kelamin, dan nomor telepon.
        </li>
        <li>
          <span className="font-semibold text-foreground">3. Alamat Pengantaran:</span> Tentukan
          titik alamat pengantaran, lalu pilih paket mingguan.
        </li>
      </ol>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Sudah pernah mendaftar atau akun operasional?{' '}
        <Link href="/login" className="font-semibold text-primary underline">
          Masuk di sini
        </Link>
      </p>
    </div>
  );
}
