import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import TrustpilotBadge from "./TrustpilotBadge";

export default function Footer() {
  return (
    <footer className="w-full border-t border-[#15233D] bg-[#061024]">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-10 px-6 py-8 lg:flex-row lg:items-start lg:justify-between lg:px-8">
        <div className="min-w-[220px]">
          <Link to="/" className="flex items-center gap-3">
            <span className="text-[20px] font-extrabold tracking-normal">
              <span className="text-[#1EA7FF]">WeGo</span>
              <span className="text-[#61D737]">Exchange</span>
            </span>
          </Link>

          <p className="mt-4 max-w-[260px] text-[15px] leading-[30px] text-[#A9B8D6]">
            Wallet-first crypto swaps across CEX, DeFi, and cross-chain routes
            with transparent route review.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 xl:grid-cols-3 xl:gap-12">
          <FooterColumn
            title="Product"
            links={[
              { label: "How it works", href: "/how-it-works" },
              { label: "About", href: "/about" },
            ]}
          />

          <FooterColumn
            title="Company"
            links={[
              { label: "FAQ", href: "/faq" },
              { label: "Support", href: "/support" },
              { label: "Privacy Policy", href: "/privacy-policy" },
            ]}
          />

          <FooterColumn
            title="Legal"
            links={[
              { label: "Terms of Service", href: "/terms" },
              { label: "Refund Policy", href: "/refund-policy" },
            ]}
          />
        </div>

        <div className="min-w-[220px] text-left lg:text-right">
          <p className="text-[15px] font-medium text-[#DDE7FF]">
            Copyright 2026 WeGoExchange
          </p>

          <p className="mt-3 text-[15px] text-[#A9B8D6]">
            Official domain: wego.exchange.
          </p>

          <div className="mt-5 flex items-center gap-4 lg:justify-end">
            <SocialIcon
              href="https://x.com/wegoexchange"
              icon={<XBrandIcon className="h-5 w-5" />}
              label="X: @wegoexchange"
            />
            <SocialIcon
              href="https://t.me/wegoexchange"
              icon={<TelegramBrandIcon className="h-5 w-5" />}
              label="Telegram: wegoexchange"
            />
            <SocialIcon
              href="https://discord.gg/wegoexchange"
              icon={<DiscordBrandIcon className="h-5 w-5" />}
              label="Discord: WeGoExchange"
            />
          </div>

          <div className="mt-5 lg:flex lg:justify-end">
            <TrustpilotBadge compact />
          </div>
        </div>
      </div>
    </footer>
  );
}

type FooterColumnProps = {
  title: string;
  links: {
    label: string;
    href: string;
  }[];
};

function FooterColumn({ title, links }: FooterColumnProps) {
  return (
    <div>
      <h3 className="text-[15px] font-bold text-white">{title}</h3>

      <div className="mt-4 flex flex-col gap-3">
        {links.map((link) => {
          const isExternal = link.href.startsWith("http");

          if (isExternal) {
            return (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="text-[15px] font-medium text-[#A9B8D6] transition hover:text-white"
              >
                {link.label}
              </a>
            );
          }

          return (
            <Link
              key={link.label}
              to={link.href}
              className="text-[15px] font-medium text-[#A9B8D6] transition hover:text-white"
            >
              {link.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function SocialIcon({
  href,
  icon,
  label,
}: {
  href: string;
  icon: ReactNode;
  label: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      className="flex h-9 w-9 items-center justify-center rounded-full text-[#DDE7FF] transition hover:-translate-y-0.5 hover:bg-[#101D38] hover:text-white"
    >
      {icon}
      <span className="sr-only">{label}</span>
    </a>
  );
}

function XBrandIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.9 10.47 21.35 2h-1.76l-6.47 7.35L7.96 2H2l7.81 11.12L2 22h1.76l6.83-7.76L16.04 22H22l-8.1-11.53Zm-2.42 2.75-.79-1.1L4.39 3.3h2.72l5.08 7.11.79 1.1 6.61 9.25h-2.72l-5.39-7.54Z" />
    </svg>
  );
}

function TelegramBrandIcon({ className }: { className?: string }) {
  return (
    <svg className={`${className || ""} text-[#2AABEE]`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.6 4.2 2.9 11.03c-1.21.49-1.2 1.18-.22 1.48l4.55 1.42 1.75 5.36c.22.61.11.85.75.85.49 0 .71-.23.99-.5l2.38-2.31 4.95 3.66c.91.5 1.57.24 1.8-.84L23.1 5.12c.33-1.32-.51-1.92-2.5-.92Zm-2.85 3.46-8.46 7.63-.32 3.43-1.55-4.8 10.98-6.91c.48-.3.93-.13-.65.65Z" />
    </svg>
  );
}

function DiscordBrandIcon({ className }: { className?: string }) {
  return (
    <svg className={`${className || ""} text-[#5865F2]`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19.54 5.34A16.08 16.08 0 0 0 15.49 4c-.17.31-.37.74-.5 1.07a15.04 15.04 0 0 0-4.5 0C10.36 4.74 10.16 4.31 9.99 4a16.2 16.2 0 0 0-4.06 1.35C3.37 9.22 2.68 13 3.03 16.72A16.3 16.3 0 0 0 8 19.25c.4-.55.76-1.13 1.07-1.74-.59-.22-1.15-.49-1.68-.8.14-.1.27-.21.4-.32a11.55 11.55 0 0 0 9.9 0c.13.11.26.22.4.32-.53.31-1.09.58-1.68.8.31.61.67 1.19 1.07 1.74a16.24 16.24 0 0 0 4.98-2.53c.42-4.31-.72-8.05-2.92-11.38ZM9.55 14.43c-.97 0-1.77-.9-1.77-2s.78-2 1.77-2c.98 0 1.78.9 1.76 2 0 1.1-.78 2-1.76 2Zm6.39 0c-.97 0-1.76-.9-1.76-2s.78-2 1.76-2c.99 0 1.78.9 1.77 2 0 1.1-.78 2-1.77 2Z" />
    </svg>
  );
}
