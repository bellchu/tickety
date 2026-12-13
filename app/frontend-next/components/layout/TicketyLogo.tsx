import Image from "next/image";
import { PRODUCT_LOCKUP_NAME, PRODUCT_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

const logoSizes = {
  sm: "gap-1.5 text-[14px] [&_img]:size-6",
  md: "gap-1.5 text-[15px] [&_img]:size-7 lg:gap-2 lg:text-[17px] lg:[&_img]:size-8",
  lg: "gap-1.5 text-[14px] [&_img]:size-6 sm:gap-2 sm:text-[19px] sm:[&_img]:size-8",
  xl: "gap-2.5 text-[21px] [&_img]:size-9 sm:text-[24px] sm:[&_img]:size-10",
};

export function TicketyLogo({
  inverse = false,
  size = "lg",
}: {
  inverse?: boolean;
  size?: keyof typeof logoSizes;
}) {
  return (
    <span
      role="img"
      aria-label={PRODUCT_LOCKUP_NAME}
      className={cn(
        "inline-flex items-center whitespace-nowrap align-middle font-[Geist,Arial,sans-serif] font-medium leading-none tracking-[-0.025em]",
        inverse ? "text-white" : "text-[#0A0B0D]",
        logoSizes[size]
      )}
    >
      <Image
        src={inverse ? "/brand/tickety-mark-reversed.svg" : "/brand/tickety-mark.svg"}
        width={32}
        height={32}
        alt=""
        unoptimized
      />
      {PRODUCT_NAME}
    </span>
  );
}
