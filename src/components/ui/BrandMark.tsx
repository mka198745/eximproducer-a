import React from "react";

export function BrandMark({
  variant = "dark",
  compact = false,
}: {
  variant?: "dark" | "light";
  compact?: boolean;
}) {
  const isDark = variant === "dark";
  return (
    <div className="flex items-center gap-3 select-none">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
          isDark ? "bg-[#1F5EFF] shadow-sm shadow-[#1F5EFF]/30" : "bg-[#0B1F3A]"
        }`}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M12 2.5L20 7V17L12 21.5L4 17V7L12 2.5Z"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M8.2 9.2H15.8M8.2 12H13.8M8.2 14.8H15.8"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <circle cx="16.2" cy="12" r="1.25" fill="#00A86B" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight min-w-0">
          <div
            className={`text-[15px] font-extrabold tracking-[0.12em] ${
              isDark ? "text-white" : "text-[#0B1F3A]"
            }`}
          >
            EXIMERA
          </div>
          <div
            className={`text-[10px] font-semibold tracking-[0.14em] uppercase truncate ${
              isDark ? "text-[#BFC5CE]" : "text-[#526071]"
            }`}
          >
            Üretici Portalı
          </div>
        </div>
      )}
    </div>
  );
}
