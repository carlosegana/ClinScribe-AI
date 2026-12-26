import Link from 'next/link';
import { UserButton } from '@clerk/nextjs';
import Logo from './Logo';

export default function AppHeader() {
  return (
    <header className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-[var(--cs-line)]">
      <div className="max-w-[1240px] mx-auto px-5 lg:px-10 h-16 flex items-center justify-between">
        <Link href="/"><Logo /></Link>
        <UserButton />
      </div>
    </header>
  );
}
