export interface ModelOption {
  id: string;
  label: string;
}

export function filterModelOptions(
  options: readonly ModelOption[],
  query: string,
): ModelOption[] {
  const normalizedQuery = query.trim().toLowerCase();

  if (!normalizedQuery) {
    return [...options];
  }

  return options.filter(
    (option) =>
      option.id.toLowerCase().includes(normalizedQuery) ||
      option.label.toLowerCase().includes(normalizedQuery),
  );
}

export const MODEL_PROVIDERS = ["foundry", "custom"] as const;

type ModelProvider = (typeof MODEL_PROVIDERS)[number];

export interface ModelChoices {
  selected?: ModelProvider;
  models?: Partial<Record<ModelProvider, string>>;
}

export function modelProviderId(model?: string, fallback?: string): ModelProvider {
  return MODEL_PROVIDERS.find((id) => model?.trim().startsWith(`${id}/`))
    ?? (fallback === "custom" ? "custom" : "foundry");
}

export function switchModelProvider(
  choices: ModelChoices,
  current: ModelProvider,
  model: string,
  selected: ModelProvider,
  options: readonly ModelOption[],
) {
  return {
    choices: { selected, models: { ...choices.models, [current]: model } },
    model: choices.models?.[selected] ?? options[0]?.id ?? `${selected}/`,
  };
}

export function validModelId(value: string) {
  const model = value.trim();
  return model.length <= 200 && /^(foundry|custom)\/[A-Za-z0-9._:/-]+$/.test(model);
}
