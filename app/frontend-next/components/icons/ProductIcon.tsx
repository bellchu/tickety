import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function ProductIcon({
  icon: Icon,
  active = false,
}: {
  icon: LucideIcon;
  active?: boolean;
}) {
  return (
    <Icon
      aria-hidden="true"
      className={cn(
        "size-[18px] shrink-0 transition-colors",
        active
          ? "text-sky-300"
          : "text-slate-400 group-hover:text-white group-focus-visible:text-white"
      )}
      strokeWidth={active ? 2.25 : 1.8}
    />
  );
}
