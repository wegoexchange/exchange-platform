import { useState } from "react";

export type PartnerKey =
  | "changelly"
  | "sushiswap"
  | "bridgers"
  | "swft"
  | "omnibridge"
  | "gmx"
  | "sideshift"
  | "xswap";

type PartnerBrand = {
  key: PartnerKey;
  name: string;
  short: string;
  href: string;
  logoUrl: string;
  background: string;
  color: string;
};

export const partnerBrands: PartnerBrand[] = [
  {
    key: "changelly",
    name: "Changelly",
    short: "C",
    href: "https://changelly.com",
    logoUrl: "/partners/transparent/changelly.png",
    background: "#101D38",
    color: "#F8FAFC",
  },
  {
    key: "bridgers",
    name: "Bridgers",
    short: "B",
    href: "https://www.bridgers.xyz",
    logoUrl: "/partners/transparent/bridgers.png",
    background: "#101D38",
    color: "#FFFFFF",
  },
  {
    key: "swft",
    name: "SWFT Blockchain",
    short: "SW",
    href: "https://www.swft.pro",
    logoUrl: "/partners/transparent/swftblockchain.png",
    background: "#101D38",
    color: "#FFFFFF",
  },
  {
    key: "omnibridge",
    name: "OmniBridge",
    short: "O",
    href: "https://omnibridge.pro",
    logoUrl: "/partners/transparent/omnibridge.png",
    background: "#101D38",
    color: "#F8FAFC",
  },
  {
    key: "gmx",
    name: "GMX",
    short: "G",
    href: "https://gmx.io",
    logoUrl: "/partners/transparent/gmx.png",
    background: "#101D38",
    color: "#FFFFFF",
  },
  {
    key: "xswap",
    name: "XSwap",
    short: "X",
    href: "https://xspswap.finance",
    logoUrl: "/partners/transparent/xswap.png",
    background: "#101D38",
    color: "#FFFFFF",
  },
  {
    key: "sushiswap",
    name: "SushiSwap",
    short: "S",
    href: "https://www.sushi.com",
    logoUrl: "/partners/transparent/sushiswap.png",
    background: "#101D38",
    color: "#FFFFFF",
  },
  {
    key: "sideshift",
    name: "SideShift",
    short: "SS",
    href: "https://sideshift.ai",
    logoUrl: "/partners/transparent/sideshift.png",
    background: "#101D38",
    color: "#F8FAFC",
  },
];

export function PartnerLogoMark({
  partner,
  size = "md",
}: {
  partner: PartnerBrand;
  size?: "sm" | "md" | "lg";
}) {
  const [failed, setFailed] = useState(false);
  const sizeClass =
    size === "lg"
      ? "h-10 w-[150px] text-[15px]"
      : size === "sm"
        ? "h-7 w-[105px] text-[11px]"
        : "h-9 w-[135px] text-[13px]";

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] font-extrabold tracking-normal ${sizeClass}`}
      style={failed ? { background: partner.background, color: partner.color } : undefined}
      aria-hidden="true"
    >
      {failed ? (
        partner.short
      ) : (
        <img
          src={partner.logoUrl}
          alt=""
          className="h-full w-full object-contain"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

export function PartnerLogoPill({
  partner,
  compact = false,
}: {
  partner: PartnerBrand;
  compact?: boolean;
}) {
  return (
    <a
      href={partner.href}
      target="_blank"
      rel="noreferrer"
      aria-label={partner.name}
      title={partner.name}
      className={`flex h-16 min-w-[210px] items-center justify-center rounded-[14px] border border-[#1B2C4C] bg-[#0B1730] text-left transition hover:-translate-y-0.5 hover:border-[#3B62A8] hover:bg-[#101D38] ${
        compact ? "px-4" : "px-5"
      }`}
    >
      <PartnerLogoMark partner={partner} size="lg" />
    </a>
  );
}
