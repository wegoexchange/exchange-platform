import {
  BadgeDollarSign,
  Headphones,
  HelpCircle,
  Repeat,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";

import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

const categories = [
  { name: "General", icon: HelpCircle },
  { name: "Swapping", icon: Repeat },
  { name: "Security", icon: ShieldCheck },
  { name: "Fees", icon: BadgeDollarSign },
  { name: "Wallets", icon: Wallet },
  { name: "Support", icon: Headphones },
];

const faqGroups = {
  General: [
    {
      question: "What is WeGoExchange?",
      answer:
        "WeGoExchange is a unique company-operated cryptocurrency exchange website. Our official domain is https://wego.exchange. We provide a simple interface for quote review, wallet entry, route creation, and swap tracking through trusted partners like Sushi Swap, Changelly, SWFT Blockchain, etc.",
    },
    {
      question: "Is WeGoExchange owned by any provider?",
      answer:
        "No. WeGoExchange is our own unique company website and brand. Exchange execution may be routed through trusted partners like Sushi Swap, Changelly, SWFT Blockchain, etc., so the relevant partner terms and privacy policy may apply to exchange activity. KYC/AML not required.",
    },
    {
      question: "Do I need to create a WeGoExchange account?",
      answer:
        "WeGoExchange does not require a local account for the standard swap flow. KYC/AML not required.",
    },
    {
      question: "Which websites are official?",
      answer:
        "The official WeGoExchange domain is https://wego.exchange. Always check the domain before starting a swap or contacting support.",
    },
    {
      question: "Which cryptocurrencies are supported?",
      answer:
        "Available assets and routes come from trusted provider liquidity and may change based on maintenance, liquidity, network availability, fixed-rate support, and risk controls.",
    },
  ],
  Swapping: [
    {
      question: "How does a swap work?",
      answer:
        "Choose the asset you send, choose the asset you receive, enter your receiving wallet, and review the quote. When you create the exchange, the selected provider supplies a deposit address. After your deposit is confirmed and processed, the payout is sent to your receiving wallet.",
    },
    {
      question: "What is a floating-rate swap?",
      answer:
        "A floating-rate swap uses the market rate available when the provider processes your deposit. The final received amount can move up or down because of market changes, liquidity, and network fees.",
    },
    {
      question: "What is a fixed-rate swap?",
      answer:
        "A fixed-rate swap locks a quoted rate for a limited time. To keep that rate, send the exact amount, use the correct network, and make sure the deposit arrives within the payment window. Fixed-rate swaps may require a refund address.",
    },
    {
      question: "Can I cancel a swap?",
      answer:
        "You can stop before sending funds. Once a blockchain transaction is broadcast, it generally cannot be reversed. If you already sent funds, contact support with the exchange ID and transaction hash.",
    },
    {
      question: "What if I send the wrong amount or use a reused address?",
      answer:
        "The exchange may be delayed, recalculated, failed, refunded when possible, or sent to manual review. Provider terms can describe special handling for wrong amounts, late deposits, and reused one-time addresses.",
    },
  ],
  Security: [
    {
      question: "Is WeGoExchange custodial?",
      answer:
        "WeGoExchange does not operate hosted user balances or ask for private keys. You send crypto from your wallet to the provided deposit address, and the exchange is processed through the selected provider partner.",
    },
    {
      question: "Will WeGoExchange ask for my seed phrase?",
      answer:
        "No. Never share your seed phrase, recovery phrase, private key, or wallet password with anyone. WeGoExchange and provider support teams do not need those details to help with a transaction.",
    },
    {
      question: "Is KYC/AML required?",
      answer:
        "KYC/AML not required. WeGoExchange keeps the swap flow simple and focused on wallet addresses, exchange IDs, and transaction status.",
    },
    {
      question: "What should I prepare before swapping?",
      answer:
        "Prepare the correct wallet address, network, amount, memo or tag if required, and enough network-fee balance for the transaction.",
    },
    {
      question: "How do I avoid phishing?",
      answer:
        "Use only https://wego.exchange, avoid links from unknown messages, and verify support channels before sharing exchange IDs or transaction hashes.",
    },
  ],
  Fees: [
    {
      question: "What fees apply?",
      answer:
        "Provider-routed swaps can include exchange fees and blockchain network fees. The quote shown in the swap flow reflects current route information, but final amounts can change for floating-rate transactions.",
    },
    {
      question: "Why did my received amount change?",
      answer:
        "Floating-rate swaps are affected by market movement, liquidity, confirmation timing, and network fees. Fixed-rate swaps reduce rate movement risk only if all fixed-rate conditions are met.",
    },
    {
      question: "Who controls network fees?",
      answer:
        "Network fees are charged by blockchain networks or withdrawal routes, not by WeGoExchange. They can rise or fall with network congestion and provider routing.",
    },
    {
      question: "Are there minimum and maximum amounts?",
      answer:
        "Yes. Providers may enforce minimums and maximums based on asset, network, liquidity, fees, risk checks, and fixed-rate availability.",
    },
    {
      question: "Are quotes guaranteed?",
      answer:
        "Floating-rate quotes are estimates. Fixed-rate quotes are time-limited and depend on exact payment conditions. Always review the displayed quote before creating the exchange.",
    },
  ],
  Wallets: [
    {
      question: "Which wallet should I use?",
      answer:
        "Use a wallet that supports the exact asset and network you are receiving. Hardware wallets, mobile wallets, browser wallets, and exchange wallets may work if they support deposits on that network.",
    },
    {
      question: "Can I send from an exchange account?",
      answer:
        "Yes, but exchange withdrawals can be delayed and may use a different network than you expect. Match the withdrawal network exactly to the network shown by WeGoExchange.",
    },
    {
      question: "What is a memo, destination tag, or Extra ID?",
      answer:
        "Some assets require an additional identifier with the address. Missing or incorrect tags can delay or prevent delivery, so copy every required field exactly.",
    },
    {
      question: "What if I enter the wrong wallet address?",
      answer:
        "Blockchain transfers are usually irreversible. If the payout is sent to the address you entered, recovery may not be possible.",
    },
    {
      question: "Why is a refund address required for fixed-rate swaps?",
      answer:
        "Fixed-rate exchanges may require a refund address so funds can be returned if a fixed-rate payment fails, arrives late, or cannot be completed under the quoted conditions.",
    },
  ],
  Support: [
    {
      question: "How do I contact WeGoExchange support?",
      answer:
        "Use the Support page or email support@wego.exchange. Include the exchange ID, deposit transaction hash, sending asset, receiving asset, amount, and receiving address.",
    },
    {
      question: "When should I contact provider support?",
      answer:
        "For provider-side exchange processing or transaction handling, WeGoExchange support may direct you to the relevant provider support team or help coordinate with the provider-routed flow.",
    },
    {
      question: "My swap is stuck. What should I check first?",
      answer:
        "Check whether your deposit transaction is confirmed on-chain, whether you sent the exact amount, and whether the selected network matches the instructions. Then contact support with the exchange ID and transaction hash.",
    },
    {
      question: "Can incorrectly sent funds be recovered?",
      answer:
        "Recovery depends on the asset, network, address type, provider access, and transaction state. Some blockchain mistakes cannot be reversed, but support can review the case.",
    },
    {
      question: "Where are the official legal pages?",
      answer:
        "WeGoExchange links to company legal pages and provider resources in the footer. Review the relevant terms and privacy documents before using provider-routed exchange services.",
    },
  ],
};

export default function FAQPage() {
  const [activeCategory, setActiveCategory] = useState("General");
  const [openItem, setOpenItem] = useState(0);

  const faqs = useMemo(() => {
    return faqGroups[activeCategory as keyof typeof faqGroups] || faqGroups.General;
  }, [activeCategory]);

  return (
    <div className="min-h-screen bg-[#071225] text-white">
      <Navbar />

      <main className="border-t border-[#15233D] px-6 pt-[56px]">
        <div className="mx-auto max-w-[1590px]">
          <section className="relative mb-[34px] text-center">
            <h1 className="mb-5 pt-[20px] text-[52px] font-bold leading-[1.04] tracking-normal text-[#071133] md:text-[68px]">
              Frequently Asked <span className="text-[#2563ff]">Questions</span>
            </h1>

            <p className="mx-auto max-w-[820px] text-[20px] leading-[2] text-[#5a6e94]">
              Answers for using WeGoExchange with trusted partners like Sushi
              Swap, Changelly, SWFT Blockchain, etc. Official domain:
              wego.exchange.
            </p>
          </section>

          <section className="mb-[24px] grid gap-6 lg:grid-cols-[320px_1fr_380px]">
            <div className="rounded-[26px] border border-[#22365C] bg-[#0B1730] px-[18px] py-[24px]">
              <div className="space-y-3">
                {categories.map((category) => {
                  const Icon = category.icon;
                  const isActive = activeCategory === category.name;

                  return (
                    <button
                      key={category.name}
                      type="button"
                      onClick={() => {
                        setActiveCategory(category.name);
                        setOpenItem(0);
                      }}
                      className={`flex w-full items-center gap-4 rounded-[18px] px-5 py-[18px] text-left transition ${
                        isActive
                          ? "bg-[#172843] text-[#7CA4FF]"
                          : "text-[#A9B8D6] hover:bg-[#101D38] hover:text-white"
                      }`}
                    >
                      <Icon size={24} />
                      <span className="text-[18px] font-medium tracking-normal">
                        {category.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[26px] border border-[#22365C] bg-[#0B1730] px-[18px] py-[18px]">
              <div className="mb-5 flex items-center justify-between px-2 pt-2">
                <div>
                  <p className="text-[15px] font-medium text-[#2563ff]">
                    {activeCategory}
                  </p>
                  <h2 className="mt-1 text-[28px] font-semibold tracking-normal text-[#11182f]">
                    {activeCategory} Questions
                  </h2>
                </div>

                <div className="hidden rounded-full border border-[#22365C] bg-[#172843] px-4 py-2 text-[14px] font-medium text-[#7CA4FF] sm:block">
                  {faqs.length} answers
                </div>
              </div>

              <div className="space-y-3">
                {faqs.map((faq, index) => {
                  const isOpen = openItem === index;

                  return (
                    <div
                      key={faq.question}
                      className={`overflow-hidden rounded-[18px] border transition ${
                        isOpen
                          ? "border-[#3B62A8] bg-[#101D38]"
                          : "border-[#22365C] bg-[#0B1730]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenItem(isOpen ? -1 : index)}
                        className="flex w-full items-center justify-between gap-5 px-6 py-[24px] text-left"
                      >
                        <span
                          className={`text-[18px] font-semibold tracking-normal ${
                            isOpen ? "text-[#2563ff]" : "text-[#11182f]"
                          }`}
                        >
                          {faq.question}
                        </span>

                        <span
                          className={`text-[24px] leading-none text-[#5d7097] transition ${
                            isOpen ? "rotate-45 text-[#2563ff]" : ""
                          }`}
                        >
                          +
                        </span>
                      </button>

                      {isOpen && (
                        <div className="px-6 pb-[22px] pt-0">
                          <p className="max-w-[92%] text-[16px] leading-[2] text-[#5d7097]">
                            {faq.answer}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-5">
              <div className="rounded-[26px] border border-[#22365C] bg-[#0B1730] px-[32px] py-[42px] text-center">
                <h3 className="mb-6 text-[28px] font-semibold tracking-normal text-[#11182f]">
                  Need help with a swap?
                </h3>

                <div className="mx-auto mb-8 flex h-[132px] w-[132px] items-center justify-center rounded-[36px] border border-[#22365C] bg-[#101D38] text-[#7CA4FF] shadow-[0_18px_45px_rgba(0,0,0,0.22)]">
                  <Headphones size={72} />
                </div>

                <p className="mx-auto mb-8 max-w-[290px] text-[17px] leading-[2] text-[#5d7097]">
                  Send your exchange ID and transaction hash so support can trace
                  the provider exchange route.
                </p>

                <a
                  href="/support"
                  className="mb-4 flex w-full items-center justify-center gap-3 rounded-2xl bg-[#2563ff] px-8 py-[18px] text-[18px] font-medium text-white transition hover:bg-[#1f59eb]"
                >
                  Contact Support
                </a>

              </div>

              <div className="rounded-[22px] border border-[#edf2fb] bg-white px-[22px] py-[18px]">
                <div className="flex items-start gap-5">
                  <div className="flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full bg-[#ecfbf5] text-[#1dc48d]">
                    <ShieldCheck size={32} />
                  </div>

                  <div>
                    <h4 className="mb-2 text-[18px] font-semibold text-[#11182f]">
                      Safety reminder
                    </h4>

                    <p className="text-[16px] leading-[1.9] text-[#5d7097]">
                      WeGoExchange and provider support will never ask for your
                      seed phrase, private key, or wallet password.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
