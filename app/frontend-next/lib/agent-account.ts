import type { UserCreateInput, UserOut, UserUpdateInput } from "./types";

export function accountDraft(user: UserOut | null) {
  return {
    name: user?.name ?? "",
    email: user?.email ?? "",
    title: user?.title ?? "",
    role: user?.role ?? "agent",
    password: "",
  };
}

type AccountDraft = ReturnType<typeof accountDraft>;
export type AccountSave =
  | { kind: "create"; payload: UserCreateInput }
  | { kind: "edit"; id: string; payload: UserUpdateInput };

export function accountChanges(user: UserOut | null, draft: AccountDraft, demoMode: boolean) {
  const name = draft.name.trim();
  const email = draft.email.trim();
  const title = draft.title.trim();
  const role = draft.role;
  const password = user && demoMode ? "" : draft.password;
  const errors: Partial<Record<keyof AccountDraft, string>> = {};
  if (Array.from(name).length > 120) errors.name = "Use 120 characters or fewer.";
  if (Array.from(email).length > 320) errors.email = "Use 320 characters or fewer.";
  if (Array.from(title).length > 255) errors.title = "Use 255 characters or fewer.";
  const passwordLength = Array.from(password).length;
  if (passwordLength && (passwordLength < 8 || passwordLength > 1024)) {
    errors.password = "Use 8 to 1,024 characters or leave this field blank.";
  }

  let save: AccountSave | null = null;
  if (name && email && !Object.keys(errors).length) {
    const credentials = password ? { password } : {};
    if (user) {
      const payload: UserUpdateInput = { ...credentials };
      if (name !== user.name.trim()) payload.name = name;
      if (email !== user.email?.trim()) payload.email = email;
      if (title !== (user.title ?? "").trim()) payload.title = title;
      if (role !== user.role) payload.role = role;
      if (Object.keys(payload).length) save = { kind: "edit", id: user.id, payload };
    } else {
      save = { kind: "create", payload: { name, email, role, ...(title && { title }), ...credentials } };
    }
  }
  return { errors, save };
}
