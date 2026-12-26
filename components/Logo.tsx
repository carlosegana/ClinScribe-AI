import Image from 'next/image';

export default function Logo({ white = false }: { white?: boolean }) {
  return (
    <Image src={white ? '/logo-white.png' : '/logo.png'} width={889} height={192} alt="ClinScribe AI"
      className="block h-12 w-auto" unoptimized priority={!white} />
  );
}
