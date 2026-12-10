import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold text-stone-900">Page not found</h1>
      <p lang="ar" dir="rtl" className="text-stone-600">
        الصفحة غير موجودة
      </p>
      <p lang="ur" dir="rtl" className="text-stone-600">
        صفحہ نہیں ملا
      </p>
      <Link href="/en" className="text-emerald-800 underline">
        Back to the start
      </Link>
    </main>
  );
}
