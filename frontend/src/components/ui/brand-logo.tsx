import Image from "next/image";
import Link from "next/link";

type BrandLogoProps = {
  light?: boolean;
};

export function BrandLogo({ light = false }: BrandLogoProps) {
  return (
    <Link
      href="/"
      aria-label="What Next? home"
      className={`brand-logo-link ${light ? "brand-logo-link-light" : ""}`}
    >
      <Image
        src="/What%20Next_%20Purple%20Direction%20Logo.png"
        alt="What Next?"
        width={168}
        height={95}
        priority
        className="brand-logo-image"
      />
    </Link>
  );
}
