import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ServiceView = "catalog" | "requests";

export function ServiceTabs({ activeView, onSelect, services, requests }: {
  activeView: ServiceView;
  onSelect: (view: ServiceView) => void;
  services: number;
  requests: number;
}) {
  const catalogRef = useRef<HTMLButtonElement>(null);
  const requestsRef = useRef<HTMLButtonElement>(null);
  const tabs = [
    { id: "catalog", label: "Catalog", count: services, ref: catalogRef },
    { id: "requests", label: "Requests", count: requests, ref: requestsRef },
  ] as const;

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
      case "ArrowRight": next = (index + 1) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    onSelect(tabs[next].id);
    tabs[next].ref.current?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="Service workspace view"
      className="grid w-full grid-cols-2 gap-1 rounded-xl border border-linen-400 bg-linen-50 p-1 sm:w-fit"
    >
      {tabs.map(({ id, label, count, ref }, index) => {
        const selected = activeView === id;
        return (
          <button
            key={id}
            ref={ref}
            id={`service-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`service-panel-${id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(id)}
            onKeyDown={event => navigate(event, index)}
            className={cn(
              "flex min-h-11 min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-lg px-2 py-2 text-sm font-semibold max-[360px]:flex-col sm:px-4",
              selected ? "bg-ink-700 text-white shadow-sm" : "text-ink-600 hover:bg-linen-200"
            )}
          >
            {label}
            <span className={cn(
              "min-w-0 rounded-full px-2 py-0.5 text-xs tabular-nums [overflow-wrap:anywhere]",
              selected ? "bg-white/15" : "bg-linen-200"
            )}>
              {count.toLocaleString("en-US")}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function ServicePanel({ view, activeView, children }: {
  view: ServiceView;
  activeView: ServiceView;
  children: ReactNode;
}) {
  const active = view === activeView;
  return (
    <section
      id={`service-panel-${view}`}
      role="tabpanel"
      aria-labelledby={`service-tab-${view}`}
      hidden={!active}
      className="space-y-4"
    >
      {active && children}
    </section>
  );
}
