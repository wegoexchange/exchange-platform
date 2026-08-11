import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Coins,
  HelpCircle,
  LockKeyhole,
  Network,
  Send,
  ShieldCheck,
  Wallet,
  Zap,
} from "lucide-react";

import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

const steps = [
  {
    icon: <Coins size={22} />,
    number: "1",
    title: "Choose a Pair",
    description: "Select the asset, network, and receive token.",
    detail:
      "Pick the crypto you want to send and the crypto you want to receive. WeGoExchange checks partner route availability, estimated rate, and expected receive amount before you continue.",
  },
  {
    icon: <Wallet size={22} />,
    number: "2",
    title: "Add Wallet Details",
    description: "Enter the receiving wallet address.",
    detail:
      "Paste the destination address carefully. If a token requires a memo, tag, or payment ID, enter it exactly as shown in your wallet or exchange.",
  },
  {
    icon: <Send size={22} />,
    number: "3",
    title: "Send or Approve",
    description: "Deposit funds or approve from your wallet.",
    detail:
      "For partner exchange routes, send the exact amount to the generated deposit address. For wallet routes, approve the transaction directly in your connected wallet.",
  },
  {
    icon: <Network size={22} />,
    number: "4",
    title: "Track Confirmations",
    description: "Follow network and provider status.",
    detail:
      "Once the transaction is broadcast, confirmation time depends on the selected chain, congestion, and route provider requirements.",
  },
  {
    icon: <CheckCircle2 size={22} />,
    number: "5",
    title: "Receive Funds",
    description: "Get the exchanged asset in your wallet.",
    detail:
      "After the route is processed, the exchanged crypto is sent to your receiving wallet. Keep the exchange ID and transaction hash until completion.",
  },
];

const features = [
  {
    icon: <ShieldCheck size={28} />,
    title: "Trusted partner routes",
    description:
      "Route availability depends on partners such as Changelly, SushiSwap, Bridgers, SWFT Blockchain, OmniBridge, GMX, and SideShift.",
  },
  {
    icon: <ClipboardCheck size={28} />,
    title: "Clear review screen",
    description:
      "Check selected pair, network, amount, provider, address, and status before each step.",
  },
  {
    icon: <LockKeyhole size={28} />,
    title: "Self-custody first",
    description:
      "Private keys and seed phrases stay with you. Wallet approvals happen inside your wallet.",
  },
  {
    icon: <Zap size={28} />,
    title: "Live quote checks",
    description:
      "Estimated amounts and limits are validated before the route continues.",
  },
];

export default function HowItWorksPage() {
  const [activeStep, setActiveStep] = useState(0);
  const activeStepData = useMemo(() => steps[activeStep], [activeStep]);

  const handleStartSwap = () => {
    window.location.href = "/";
  };

  const handleFAQ = () => {
    window.location.href = "/faq";
  };

  const handleSupport = () => {
    window.location.href = "/support";
  };

  const handleNextStep = () => {
    setActiveStep((current) => (current + 1) % steps.length);
  };

  const handlePreviousStep = () => {
    setActiveStep((current) => (current === 0 ? steps.length - 1 : current - 1));
  };

  return (
    <div className="min-h-screen bg-[#071225] text-white">
      <Navbar />

      <main className="overflow-hidden bg-[#071225]">
        <section className="border-t border-[#15233D] px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1280px]">
            <div className="mx-auto max-w-[820px] text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#253B66] bg-[#101D38] px-4 py-2 text-[12px] font-extrabold uppercase text-[#A8C0FF]">
                <span className="h-2 w-2 rounded-full bg-[#7C5CFF]" />
                Wallet-first exchange flow
              </div>

              <h1 className="mt-6 text-[40px] font-extrabold leading-tight tracking-normal text-white sm:text-[56px]">
                Swap in a few clear steps.
              </h1>

              <p className="mx-auto mt-5 max-w-[720px] text-[17px] font-semibold leading-[1.8] text-[#A9B8D6]">
                WeGoExchange keeps route selection, wallet details, provider
                status, and final transaction tracking in one direct flow.
              </p>

              <div className="mt-8 flex flex-wrap justify-center gap-4">
                <button
                  type="button"
                  onClick={handleStartSwap}
                  className="inline-flex h-12 items-center justify-center gap-3 rounded-[12px] bg-[#155EEF] px-6 text-[15px] font-extrabold text-white shadow-[0_14px_32px_rgba(21,94,239,0.28)] transition hover:bg-[#0F4CD6]"
                >
                  Start a swap
                  <ArrowRight size={18} />
                </button>

                <button
                  type="button"
                  onClick={handleNextStep}
                  className="inline-flex h-12 items-center justify-center gap-3 rounded-[12px] border border-[#273B63] bg-[#101D38] px-6 text-[15px] font-extrabold text-[#D7E2FF] transition hover:border-[#3B62A8] hover:bg-[#142443]"
                >
                  Preview steps
                </button>
              </div>
            </div>

            <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-5">
              {steps.map((step, index) => {
                const isActive = activeStep === index;

                return (
                  <button
                    key={step.number}
                    type="button"
                    onClick={() => setActiveStep(index)}
                    className={`flex min-h-[230px] flex-col rounded-[18px] border p-6 text-left transition ${
                      isActive
                        ? "border-[#2E67FF] bg-[#101D38] shadow-[0_18px_45px_rgba(21,94,239,0.18)]"
                        : "border-[#172843] bg-[#0B1730] hover:border-[#3B62A8] hover:bg-[#101D38]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`flex h-12 w-12 items-center justify-center rounded-[14px] ${
                          isActive
                            ? "bg-[#155EEF] text-white"
                            : "bg-[#16284D] text-[#8FA6D1]"
                        }`}
                      >
                        {step.icon}
                      </span>
                      <span className="text-[13px] font-extrabold text-[#7CA4FF]">
                        {String(step.number).padStart(2, "0")}
                      </span>
                    </div>

                    <h3 className="mt-6 text-[20px] font-extrabold tracking-normal text-white">
                      {step.title}
                    </h3>

                    <p className="mt-3 text-[15px] font-semibold leading-[1.65] text-[#A9B8D6]">
                      {step.description}
                    </p>

                    <span className="mt-auto inline-flex items-center gap-2 pt-5 text-[14px] font-extrabold text-[#7CA4FF]">
                      View details
                      <ArrowRight size={15} />
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_390px]">
              <div className="rounded-[22px] border border-[#172843] bg-[#0B1730] p-6 sm:p-8">
                <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="text-[13px] font-extrabold uppercase tracking-[0.18em] text-[#7CA4FF]">
                      Step {String(activeStepData.number).padStart(2, "0")}
                    </p>

                    <h2 className="mt-3 text-[30px] font-extrabold tracking-normal text-white">
                      {activeStepData.title}
                    </h2>

                    <p className="mt-4 max-w-[760px] text-[16px] font-semibold leading-[1.85] text-[#A9B8D6]">
                      {activeStepData.detail}
                    </p>
                  </div>

                  <div className="flex shrink-0 gap-3">
                    <IconButton
                      label="Previous step"
                      onClick={handlePreviousStep}
                      icon={<ChevronLeft size={18} />}
                    />
                    <IconButton
                      label="Next step"
                      onClick={handleNextStep}
                      icon={<ChevronRight size={18} />}
                      primary
                    />
                  </div>
                </div>

                <div className="mt-8 h-2 overflow-hidden rounded-full bg-[#172843]">
                  <div
                    className="h-full rounded-full bg-[#155EEF] transition-all duration-500"
                    style={{ width: `${((activeStep + 1) / steps.length) * 100}%` }}
                  />
                </div>
              </div>

              <div className="rounded-[22px] border border-[#172843] bg-[#0B1730] p-6 sm:p-8">
                <h3 className="text-[24px] font-extrabold tracking-normal text-white">
                  Smart swap checklist
                </h3>

                <div className="mt-5 space-y-4">
                  {[
                    "Double-check the selected network",
                    "Verify the receiving wallet address",
                    "Keep your exchange ID until completed",
                  ].map((item) => (
                    <div key={item} className="flex items-start gap-3">
                      <CheckCircle2 className="mt-1 shrink-0 text-[#5DE1C2]" size={19} />
                      <p className="text-[15px] font-semibold leading-[1.8] text-[#A9B8D6]">
                        {item}
                      </p>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleStartSwap}
                  className="mt-7 flex h-12 w-full items-center justify-center gap-3 rounded-[12px] bg-[#155EEF] px-6 text-[15px] font-extrabold text-white transition hover:bg-[#0F4CD6]"
                >
                  Create exchange
                  <ArrowRight size={18} />
                </button>
              </div>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              {features.map((feature) => (
                <FeatureCard key={feature.title} {...feature} />
              ))}
            </div>

            <div className="mt-8 flex flex-col items-start justify-between gap-6 rounded-[22px] border border-[#172843] bg-[#0B1730] p-6 sm:p-8 lg:flex-row lg:items-center">
              <div className="flex items-start gap-5">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[16px] bg-[#16284D] text-[#7CA4FF]">
                  <HelpCircle size={28} />
                </div>

                <div>
                  <h3 className="text-[28px] font-extrabold tracking-normal text-white">
                    Have questions?
                  </h3>
                  <p className="mt-3 text-[16px] font-semibold leading-[1.7] text-[#A9B8D6]">
                    Review the FAQ or contact support if you need help with a
                    route, exchange ID, or transaction hash.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleFAQ}
                  className="inline-flex h-12 items-center justify-center rounded-[12px] border border-[#273B63] bg-[#101D38] px-6 text-[15px] font-extrabold text-[#D7E2FF] transition hover:border-[#3B62A8] hover:bg-[#142443]"
                >
                  View FAQ
                </button>
                <button
                  type="button"
                  onClick={handleSupport}
                  className="inline-flex h-12 items-center justify-center rounded-[12px] bg-[#155EEF] px-6 text-[15px] font-extrabold text-white transition hover:bg-[#0F4CD6]"
                >
                  Contact support
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

function IconButton({
  label,
  icon,
  onClick,
  primary = false,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
        primary
          ? "bg-[#155EEF] text-white hover:bg-[#0F4CD6]"
          : "border border-[#273B63] bg-[#101D38] text-[#D7E2FF] hover:border-[#3B62A8] hover:bg-[#142443]"
      }`}
    >
      {icon}
    </button>
  );
}

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-[18px] border border-[#172843] bg-[#0B1730] p-6">
      <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#16284D] text-[#7CA4FF]">
        {icon}
      </div>
      <h4 className="mt-5 text-[18px] font-extrabold tracking-normal text-white">
        {title}
      </h4>
      <p className="mt-3 text-[15px] font-semibold leading-[1.7] text-[#A9B8D6]">
        {description}
      </p>
    </div>
  );
}
