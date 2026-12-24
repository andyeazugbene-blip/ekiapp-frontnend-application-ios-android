"use client";

import Link from "next/link";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8F7] px-5">
      <div className="max-w-md text-center">
        <h1 className="text-3xl font-black text-[#101820]">You can&apos;t open this page</h1>
        <p className="mt-3 text-base text-slate-600">This account isn&apos;t an Eki admin. Sign in with an admin account.</p>
        <Link href="/login" className="mt-6 inline-flex h-11 items-center rounded-xl bg-[#096B4A] px-6 text-sm font-bold text-white hover:bg-[#075A3E]">
          Back to sign in
        </Link>
      </div>
    </div>
  );
}
