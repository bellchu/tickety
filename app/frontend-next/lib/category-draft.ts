import type { TicketCategory } from "./types";

export const categoryNameLimit = 100;

export function categoryNameError(input: string, categories: TicketCategory[]) {
  const name = input.trim();
  if (!name) return "Enter a category name.";
  if (name.includes("\0")) return "Remove the null character from the name.";
  if (Array.from(name).length > categoryNameLimit) return "Use 100 characters or fewer for ticket filters.";
  if (categories.some(item => item.name === name)) return "This category already exists. Choose another name.";
  return null;
}

export const categoryColors = [
  { value: "slate", label: "Slate", swatch: "bg-slate-500" },
  { value: "blue", label: "Blue", swatch: "bg-blue-500" },
  { value: "emerald", label: "Emerald", swatch: "bg-emerald-500" },
  { value: "amber", label: "Amber", swatch: "bg-amber-400" },
  { value: "violet", label: "Violet", swatch: "bg-violet-500" },
  { value: "cyan", label: "Cyan", swatch: "bg-cyan-500" },
  { value: "red", label: "Red", swatch: "bg-rust-500" },
] as const;
