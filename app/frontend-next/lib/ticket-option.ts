export const optionColors = [
  { value: "slate", label: "Slate", className: "bg-linen-500" },
  { value: "blue", label: "Blue", className: "bg-blue-500" },
  { value: "amber", label: "Amber", className: "bg-amber-500" },
  { value: "red", label: "Red", className: "bg-rust-500" },
  { value: "moss", label: "Moss", className: "bg-moss-500" },
  { value: "clay", label: "Clay", className: "bg-clay-500" },
] as const;

export type OptionKind = "status" | "priority";
export type OptionDraft = {
  name: string;
  label: string;
  color: (typeof optionColors)[number]["value"];
  lifecycle: "open" | "terminal";
  slaHours: string;
  weight: string;
};

export type ExistingOption = { name: string; sort_order: number };

export const nameLimit = { status: 100, priority: 32 };
export const initialOption: OptionDraft = {
  name: "", label: "", color: "slate", lifecycle: "open", slaHours: "", weight: "10",
};

export function configColorClass(color: string) {
  if (color === "emerald") return "bg-emerald-500";
  return (optionColors.find(option => option.value === color) ?? optionColors[0]).className;
}

function wholeNumber(value: string, maximum: number) {
  return /^[0-9]+$/.test(value) && Number(value) >= 1 && Number(value) <= maximum;
}

export function ticketOption(kind: OptionKind, draft: OptionDraft, items: ExistingOption[]) {
  const name = draft.name.trim();
  const label = draft.label.trim();
  const sla = draft.slaHours.trim();
  const weight = draft.weight.trim();
  const sortOrder = items.reduce((next, item) => Math.max(next, item.sort_order + 1), 0);
  const errors: Partial<Record<"name" | "label" | "slaHours" | "weight" | "order", string>> = {};
  if (!name) errors.name = "Enter an internal value.";
  else if (name.length > nameLimit[kind]) errors.name = `Use up to ${nameLimit[kind]} characters.`;
  else if (!/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(name)) {
    errors.name = "Start with A–Z, a–z or 0–9. Only spaces, hyphens and underscores are also allowed.";
  } else if (items.some(item => item.name.trim().toLowerCase() === name.toLowerCase())) {
    errors.name = `A ${kind} with this internal value already exists.`;
  }
  if (!label) errors.label = "Enter a display label.";
  else if (Array.from(label).length > 100) errors.label = "Use up to 100 characters.";
  else if (label.includes("\0")) errors.label = "Remove the null character.";
  if (kind === "priority") {
    if (sla && !wholeNumber(sla, 8_760)) errors.slaHours = "Enter 1–8,760 whole hours or leave blank.";
    if (!wholeNumber(weight, 1_000)) errors.weight = "Enter a whole number from 1 to 1,000.";
  }
  if (!Number.isInteger(sortOrder) || sortOrder > 10_000) errors.order = `The ${kind} ordering limit has been reached.`;

  const common = { name, label, color: draft.color, sort_order: sortOrder };
  const payload = kind === "status"
    ? { ...common, is_open: draft.lifecycle === "open", is_terminal: draft.lifecycle === "terminal" }
    : { ...common, sla_hours: sla ? Number(sla) : null, weight: Number(weight) };
  return { errors, payload: Object.keys(errors).length ? null : payload };
}
