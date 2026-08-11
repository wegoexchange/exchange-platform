import { Star } from "lucide-react";

export default function TrustpilotBadge({ compact = false }: { compact?: boolean }) {
  return (
    <a
      href="https://www.trustpilot.com/review/wego.exchange"
      target="_blank"
      rel="noreferrer"
      className={`inline-flex items-center rounded-[14px] border border-[#1B2C4C] bg-[#0B1730] text-left shadow-[0_14px_34px_rgba(0,0,0,0.18)] transition hover:-translate-y-0.5 hover:border-[#28C77B] hover:bg-[#101D38] ${
        compact ? "gap-3 px-4 py-3" : "gap-4 px-5 py-4"
      }`}
      aria-label="Review WeGoExchange on Trustpilot"
      title="Review WeGoExchange on Trustpilot"
    >
      <span className="flex items-center gap-1">
        {Array.from({ length: 5 }).map((_, index) => (
          <span
            key={index}
            className="flex h-7 w-7 items-center justify-center rounded-[4px] bg-[#00B67A] text-white"
          >
            <Star size={15} fill="currentColor" strokeWidth={1.8} />
          </span>
        ))}
      </span>
      <span>
        <span className="block text-[15px] font-extrabold text-white">
          Trustpilot
        </span>
        <span className="block text-[12px] font-bold text-[#A9B8D6]">
          Review WeGoExchange
        </span>
      </span>
    </a>
  );
}
