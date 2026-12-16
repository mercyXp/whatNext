import Link from "next/link";
import { BrandLogo } from "@/components/ui/brand-logo";

export default function DashboardPage() {
  return (
    <main className="min-h-screen bg-[#F7F3EC]">
      <nav className="flex h-[72px] items-center justify-between border-b border-[#ded8ca] px-6">
        <BrandLogo />
        <div className="h-9 w-9 rounded-full bg-[#E9DFF7]" />
      </nav>
      <div className="mx-auto max-w-[1100px] px-6 py-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#625A68]">Good morning</p>
        <h1 className="mt-3 text-4xl font-black tracking-tight">Where would you like to go next?</h1>
        <div className="mt-10 grid gap-5 md:grid-cols-[1.4fr_.6fr]">
          <Link href="/discover" className="rounded-[28px] bg-[#49336D] p-8 text-white">
            <p className="text-xs font-bold uppercase tracking-widest text-[#E9DFF7]">Continue discovery</p>
            <h2 className="mt-6 max-w-md text-3xl font-bold leading-tight">Your next move is clearer than it may feel.</h2>
            <span className="mt-8 inline-block rounded-full bg-[#7250B5] px-5 py-3 text-sm font-bold">Talk to your mentor →</span>
          </Link>
          <aside className="rounded-[28px] bg-[#E9DFF7] p-8">
            <p className="text-xs font-bold uppercase tracking-widest text-[#625A68]">Your profile</p>
            <div className="mt-6 text-5xl font-black">18%</div>
            <p className="mt-2 text-sm text-[#625A68]">complete</p>
          </aside>
        </div>
      </div>
    </main>
  );
}
