import { Link } from "wouter";

export default function NotFound() {
  return (
    <div className="seed-dots flex min-h-[50vh] flex-col items-center justify-center gap-3 rounded-xl border bg-card p-10 text-center">
      <div className="num font-display text-5xl text-primary">٤٠٤</div>
      <p className="font-display text-xl">هذه الصفحة غير موجودة</p>
      <Link href="/" className="text-sm text-primary hover:underline" data-testid="link-home">العودة إلى النظرة العامة</Link>
    </div>
  );
}
