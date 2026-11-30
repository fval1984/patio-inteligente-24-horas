/** Nome de usuário é a identificação de acesso. O e-mail do Auth permanece só como chave técnica. */

export type AuthUserLite = {
  id: string;
  email?: string | null;
  created_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

export function normalizeUsername(raw: string): string {
  return (raw || "")
    .toString()
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9._-]/g, ".")
    .replace(/\.+/g, ".")
    .replace(/^\.|\.$/g, "");
}

export function isValidUsername(raw: string): boolean {
  if ((raw || "").includes("@")) return false;
  const norm = normalizeUsername(raw);
  return norm.length >= 3 && norm.length <= 48 && norm === (raw || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function usernameRejection(raw: string): string | null {
  const value = (raw || "").trim();
  if (!value) return "Informe o usuário.";
  if (value.includes("@")) return "O acesso é pelo nome de usuário. O e-mail não identifica o login.";
  if (!isValidUsername(value)) {
    return "Usuário inválido. Use de 3 a 48 caracteres: letras, números, ponto, hífen ou _.";
  }
  return null;
}

export function isTechnicalAuthEmail(email: string): boolean {
  return /@gestor\.(invalid|local)$/i.test((email || "").trim());
}

export function usernameFromAuthEmail(email: string): string {
  const value = (email || "").trim().toLowerCase();
  const technical = value.match(/^([a-z0-9._-]+)@gestor\.(invalid|local)$/);
  if (technical) return technical[1];
  const local = value.split("@")[0] || "";
  return normalizeUsername(local);
}

export function technicalAuthEmail(username: string): string {
  return `${normalizeUsername(username)}@gestor.invalid`;
}

export function isContactEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((raw || "").trim());
}

export function pickAuthUserForUsername(
  usernameRaw: string,
  users: AuthUserLite[],
  mappedUserId?: string | null
): { user: AuthUserLite | null; ambiguous: boolean } {
  const username = normalizeUsername(usernameRaw);
  if (!username) return { user: null, ambiguous: false };
  if (mappedUserId) {
    const mapped = users.find((user) => user.id === mappedUserId);
    if (mapped) return { user: mapped, ambiguous: false };
  }
  const synthetic = users.filter((user) => {
    const email = String(user.email || "").toLowerCase();
    return email === `${username}@gestor.invalid` || email === `${username}@gestor.local`;
  });
  if (synthetic.length === 1) return { user: synthetic[0], ambiguous: false };
  if (synthetic.length > 1) return { user: null, ambiguous: true };

  const byMeta = users.filter((user) => normalizeUsername(String(user.user_metadata?.username || "")) === username);
  if (byMeta.length === 1) return { user: byMeta[0], ambiguous: false };
  if (byMeta.length > 1) return { user: null, ambiguous: true };

  const byLocal = users.filter((user) => usernameFromAuthEmail(String(user.email || "")) === username);
  if (byLocal.length === 1) return { user: byLocal[0], ambiguous: false };
  if (byLocal.length > 1) return { user: null, ambiguous: true };
  return { user: null, ambiguous: false };
}

export async function listAuthUsers(supabaseUrl: string, serviceRoleKey: string): Promise<AuthUserLite[]> {
  const out: AuthUserLite[] = [];
  let page = 1;
  const perPage = 200;
  for (let guard = 0; guard < 60; guard++) {
    const response = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=${page}&per_page=${perPage}`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        Accept: "application/json",
      },
    });
    if (!response.ok) {
      if (page === 1) throw new Error("auth_list_failed");
      break;
    }
    const json: { users?: AuthUserLite[] } = await response.json().catch(() => ({}));
    const users = Array.isArray(json.users) ? json.users : [];
    out.push(...users);
    if (users.length < perPage) break;
    page += 1;
  }
  return out;
}
