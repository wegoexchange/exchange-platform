import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Coins,
  Headphones,
  LockKeyhole,
  Network,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";

import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import SwapCard from "../components/SwapCard";
import { PartnerLogoPill, partnerBrands } from "../components/PartnerLogos";

import { logUserAgent } from "../api/client";

const intelligenceItems = [
  {
    icon: <Zap size={18} />,
    eyebrow: "Live route",
    title: "Only available pairs are shown before you swap.",
  },
  {
    icon: <Clock3 size={18} />,
    eyebrow: "Fresh quote",
    title: "Receive amounts update from the active provider.",
  },
  {
    icon: <ShieldCheck size={18} />,
    eyebrow: "Rate choice",
    title: "Choose floating or fixed routes where supported.",
  },
  {
    icon: <LockKeyhole size={18} />,
    eyebrow: "Guardrails",
    title: "Limits and route requirements stay visible.",
  },
];

const featureCards = [
  {
    icon: <ShieldCheck size={24} />,
    eyebrow: "Privacy",
    title: "Sign-up is not required",
    text: "Start from a quote and move straight into the route details without creating an account.",
  },
  {
    icon: <Coins size={24} />,
    eyebrow: "Wide choice",
    title: "Multi-network routes",
    text: "Use CEX partners, DeFi providers, and EVM wallet routes from one focused interface.",
  },
  {
    icon: <Headphones size={24} />,
    eyebrow: "24/7 support",
    title: "You will not be left alone",
    text: "Exchange IDs, wallet addresses, and transaction hashes stay easy to review.",
  },
  {
    icon: <LockKeyhole size={24} />,
    eyebrow: "Safety",
    title: "Non-custodial by design",
    text: "Wallet flows keep approvals in your wallet. We never ask for seed phrases or private keys.",
  },
];

const howItWorks = [
  {
    icon: <Coins size={20} />,
    title: "Choose a pair",
    text: "Select currencies and a supported network route.",
  },
  {
    icon: <Network size={20} />,
    title: "Review the route",
    text: "Check provider, limits, rate type, and expected receive amount.",
  },
  {
    icon: <ArrowRight size={20} />,
    title: "Send or approve",
    text: "Continue with a deposit flow or confirm from your wallet.",
  },
  {
    icon: <CheckCircle2 size={20} />,
    title: "Track status",
    text: "Follow the exchange until the route is finished.",
  },
];

export default function HomePage() {
  useEffect(() => {
    const sendUserAgent = async () => {
      const userAgent = navigator.userAgent;
      await logUserAgent({ userAgent });
    };

    sendUserAgent();
  }, []);

  return (
    <div className="min-h-screen bg-[#071225] text-white">
      <Navbar variant="dark" />

      <main>
        <section className="relative overflow-hidden border-b border-[#15233D] bg-[#071225]">
          <div className="absolute inset-0 bg-[#071225]" />
          <div className="pointer-events-none absolute -right-[220px] top-[70px] hidden h-[620px] w-[620px] rounded-full border border-[#233B63]/55 lg:block" />
          <div className="pointer-events-none absolute -right-[130px] top-[150px] hidden h-[430px] w-[430px] rounded-full border border-[#20385F]/45 lg:block" />
          <div className="absolute inset-x-0 top-0 h-px bg-[#1B2C4C]" />

          <div className="relative mx-auto grid max-w-[1540px] items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,0.98fr)_minmax(500px,0.8fr)] lg:px-8 lg:py-20 xl:gap-18">
            <div className="max-w-[700px]">
              <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#253B66] bg-[#101D38] px-3 py-2 text-[12px] font-extrabold uppercase text-[#A8C0FF]">
                <span>Wallet-first</span>
                <span className="h-1 w-1 rounded-full bg-[#7C5CFF]" />
                <span>No account</span>
                <span className="h-1 w-1 rounded-full bg-[#7C5CFF]" />
                <span>Cross-chain</span>
              </div>

              <h1 className="mt-6 max-w-[700px] text-[44px] font-extrabold leading-[1.02] tracking-normal text-white sm:text-[62px] lg:text-[78px]">
                Cross-chain swaps, made{" "}
                <span className="text-[#7C5CFF]">direct.</span>
              </h1>

              <p className="mt-6 max-w-[610px] text-[16px] font-semibold leading-[1.8] text-[#A9B8D6] sm:text-[18px]">
                WeGoExchange gives you live quotes across CEX, DeFi, and
                wallet-ready EVM routes. Choose a pair, review the details, and
                continue with the route that is actually available.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <a
                  href="#swap"
                  className="inline-flex h-12 items-center justify-center gap-3 rounded-[12px] bg-[#155EEF] px-6 text-[15px] font-extrabold text-white shadow-[0_14px_32px_rgba(21,94,239,0.32)] transition hover:bg-[#0F4CD6]"
                >
                  Start a swap
                  <ArrowRight size={18} />
                </a>
                <a
                  href="#how-it-works"
                  className="inline-flex h-12 items-center justify-center gap-3 rounded-[12px] border border-[#273B63] bg-[#101D38] px-6 text-[15px] font-extrabold text-[#D7E2FF] transition hover:border-[#3B62A8] hover:bg-[#142443]"
                >
                  How it works
                </a>
              </div>

              <div className="mt-9 grid max-w-[640px] grid-cols-1 gap-3 sm:grid-cols-3">
                <HeroMetric value="8+" label="partner routes" />
                <HeroMetric value="CEX + DEX" label="swap coverage" />
                <HeroMetric value="EVM" label="wallet-ready" />
              </div>
            </div>

            <div id="swap" className="mx-auto w-full max-w-[580px] scroll-mt-6 lg:mr-0">
              <SwapCard />
            </div>
          </div>

          <div className="relative mx-auto grid max-w-[1540px] gap-4 px-4 pb-14 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
            {intelligenceItems.map((item, index) => (
              <RouteIntelItem key={item.eyebrow} index={index + 1} {...item} />
            ))}
          </div>
        </section>

        <section className="bg-[#071225] px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1540px]">
            <div className="text-center">
              <p className="text-[12px] font-extrabold uppercase tracking-[0.22em] text-[#7395D5]">
                Route intelligence
              </p>
              <h2 className="mt-4 text-[34px] font-extrabold tracking-normal text-white sm:text-[44px]">
                Reliable service
              </h2>
              <p className="mx-auto mt-4 max-w-[620px] text-[16px] font-semibold leading-[1.7] text-[#A9B8D6]">
                Available pairs, quote freshness, and route requirements are
                checked before you move into the swap flow.
              </p>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              {featureCards.map((card, index) => (
                <FeatureCard key={card.title} index={index + 1} {...card} />
              ))}
            </div>

            <div className="mt-10 overflow-hidden rounded-[22px] border border-[#172843] bg-[#0B1730]">
              <div className="grid items-center gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_0.88fr] lg:p-10">
                <div>
                  <p className="text-[12px] font-extrabold uppercase tracking-[0.22em] text-[#72E0C1]">
                    Built for momentum
                  </p>
                  <h2 className="mt-4 text-[30px] font-extrabold leading-tight tracking-normal text-white sm:text-[40px]">
                    Fast crypto exchange
                  </h2>
                  <p className="mt-4 max-w-[560px] text-[15px] font-semibold leading-[1.75] text-[#A9B8D6]">
                    Move from a live quote to a wallet-ready or deposit-ready
                    route in one focused flow.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3 text-[12px] font-extrabold text-[#DDE7FF]">
                    <span className="rounded-full border border-[#233B63] bg-[#101D38] px-3 py-2">
                      Live receive estimates
                    </span>
                    <span className="rounded-full border border-[#233B63] bg-[#101D38] px-3 py-2">
                      Clear route review
                    </span>
                    <span className="rounded-full border border-[#233B63] bg-[#101D38] px-3 py-2">
                      On-chain status tracking
                    </span>
                  </div>
                </div>
                <div className="flex justify-center lg:justify-end">
                  <img
                    src="/images/b-e.png"
                    alt="Crypto swap route illustration"
                    className="max-h-[260px] w-full max-w-[380px] object-contain"
                  />
                </div>
              </div>
            </div>

            <div className="mt-10 overflow-hidden rounded-[22px] border border-[#172843] bg-[#0B1730]">
              <div className="grid items-center gap-8 p-6 sm:p-8 lg:grid-cols-[0.78fr_1fr] lg:p-10">
                <div className="flex justify-center lg:justify-start">
                  <img
                    src="/images/power.png"
                    alt="Non-custodial wallet protection"
                    className="max-h-[240px] w-full max-w-[300px] object-contain"
                  />
                </div>
                <div>
                  <p className="text-[12px] font-extrabold uppercase tracking-[0.22em] text-[#A8C0FF]">
                    Your wallet, your control
                  </p>
                  <h2 className="mt-4 text-[30px] font-extrabold leading-tight tracking-normal text-white sm:text-[40px]">
                    Non-custodial platform
                  </h2>
                  <p className="mt-4 max-w-[560px] text-[15px] font-semibold leading-[1.75] text-[#A9B8D6]">
                    EVM wallet routes request network switching and approvals
                    through the wallet interface, while CEX partner routes keep
                    deposit and receive details visible before you continue.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3 text-[12px] font-extrabold text-[#DDE7FF]">
                    <span className="rounded-full border border-[#233B63] bg-[#101D38] px-3 py-2">
                      No seed phrase request
                    </span>
                    <span className="rounded-full border border-[#233B63] bg-[#101D38] px-3 py-2">
                      Wallet approvals stay local
                    </span>
                    <span className="rounded-full border border-[#233B63] bg-[#101D38] px-3 py-2">
                      Network-aware connection
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="border-t border-[#15233D] bg-[#071225] px-4 py-16 text-white sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1540px]">
            <div className="text-center">
              <p className="text-[12px] font-extrabold uppercase tracking-[0.22em] text-[#155EEF]">
                Swap flow
              </p>
              <h2 className="mt-4 text-[32px] font-extrabold tracking-normal sm:text-[42px]">
                How it works
              </h2>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {howItWorks.map((step, index) => (
                <HowStep key={step.title} index={index + 1} {...step} />
              ))}
            </div>

            <div className="mt-12 rounded-[22px] border border-[#172843] bg-[#0B1730] p-6 shadow-[0_18px_45px_rgba(0,0,0,0.20)] sm:p-8">
              <p className="text-center text-[12px] font-extrabold uppercase tracking-[0.22em] text-[#7395D5]">
                Our partners
              </p>
              <h3 className="mt-3 text-center text-[24px] font-extrabold tracking-normal text-white">
                One clear swap flow.
              </h3>
              <div className="relative mt-7 overflow-hidden">
                <div className="partner-marquee-track flex w-max gap-3 py-1">
                  {[...partnerBrands, ...partnerBrands].map((partner, index) => (
                    <PartnerLogoPill
                      key={`${partner.key}-${index}`}
                      partner={partner}
                      compact
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

function HeroMetric({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-[16px] border border-[#1B2C4C] bg-[#0B1730]/90 px-4 py-4 shadow-[0_16px_42px_rgba(0,0,0,0.12)]">
      <p className="text-[22px] font-extrabold tracking-normal text-white">{value}</p>
      <p className="mt-1 text-[12px] font-bold uppercase text-[#7F91B6]">{label}</p>
    </div>
  );
}

function RouteIntelItem({
  icon,
  eyebrow,
  title,
  index,
}: {
  icon: ReactNode;
  eyebrow: string;
  title: string;
  index: number;
}) {
  return (
    <div className="rounded-[18px] border border-[#172843] bg-[#0B1730]/95 p-5 shadow-[0_18px_45px_rgba(0,0,0,0.16)]">
      <div className="flex items-center justify-between">
        <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#171B45] text-[#9A7BFF]">
          {icon}
        </div>
        <span className="text-[11px] font-extrabold text-[#52678F]">
          {String(index).padStart(2, "0")}
        </span>
      </div>
      <p className="mt-5 text-[12px] font-extrabold uppercase tracking-[0.18em] text-[#7F91B6]">
        {eyebrow}
      </p>
      <p className="mt-2 text-[15px] font-extrabold leading-[1.45] text-white">
        {title}
      </p>
    </div>
  );
}

function FeatureCard({
  icon,
  eyebrow,
  title,
  text,
  index,
}: {
  icon: ReactNode;
  eyebrow: string;
  title: string;
  text: string;
  index: number;
}) {
  return (
    <div className="rounded-[18px] border border-[#172843] bg-[#0B1730] p-6 shadow-[0_18px_45px_rgba(0,0,0,0.14)]">
      <div className="flex items-start justify-between">
        <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#11284E] text-[#5DE1C2]">
          {icon}
        </div>
        <span className="text-[11px] font-extrabold text-[#52678F]">
          {String(index).padStart(2, "0")}
        </span>
      </div>
      <p className="mt-6 text-[12px] font-extrabold uppercase tracking-[0.18em] text-[#7F91B6]">
        {eyebrow}
      </p>
      <h3 className="mt-2 text-[20px] font-extrabold tracking-normal text-white">
        {title}
      </h3>
      <p className="mt-3 text-[15px] font-semibold leading-[1.65] text-[#A9B8D6]">
        {text}
      </p>
    </div>
  );
}

function HowStep({
  icon,
  title,
  text,
  index,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  index: number;
}) {
  return (
    <div className="rounded-[18px] border border-[#172843] bg-[#0B1730] p-5 shadow-[0_14px_30px_rgba(0,0,0,0.18)]">
      <div className="flex items-center justify-between">
        <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#155EEF] text-white">
          {icon}
        </div>
        <span className="text-[12px] font-extrabold text-[#52678F]">
          {String(index).padStart(2, "0")}
        </span>
      </div>
      <h3 className="mt-5 text-[18px] font-extrabold tracking-normal text-white">
        {title}
      </h3>
      <p className="mt-2 text-[14px] font-semibold leading-[1.6] text-[#A9B8D6]">
        {text}
      </p>
    </div>
  );
}
