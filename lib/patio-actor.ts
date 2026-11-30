import { SupabaseClient } from "@supabase/supabase-js";

export type TrackManagerRole = "GESTOR_PISTA" | "VISTORIADOR" | "OPERADOR_CADASTRO" | "VISUALIZADOR" | "PRESTADOR_REMOCAO";

export type PatioActorRole = "ADM" | "GESTOR_PISTA" | "VISTORIADOR" | "VISUALIZADOR" | "PRESTADOR_REMOCAO";

export type PatioActor = {
  authUserId: string;
  ownerUserId: string;
  role: PatioActorRole;
  delegatedRole: TrackManagerRole | null;
};

const INSPECTION_ROLES = new Set<string>(["GESTOR_PISTA", "VISTORIADOR", "OPERADOR_CADASTRO"]);

export function normalizeTrackManagerRole(raw: unknown): TrackManagerRole {
  const s = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "_");
  if (s === "VISTORIADOR") return "VISTORIADOR";
  if (s === "VISUALIZADOR" || s === "VIEWER") return "VISUALIZADOR";
  if (s === "OPERADOR_CADASTRO") return "OPERADOR_CADASTRO";
  if (s === "PRESTADOR_REMOCAO" || s === "PRESTADOR_DE_REMOCAO") return "PRESTADOR_REMOCAO";
  return "GESTOR_PISTA";
}

export function trackManagerRoleLabel(role: string | null | undefined): string {
  const n = normalizeTrackManagerRole(role);
  if (n === "VISTORIADOR") return "Vistoriador";
  if (n === "VISUALIZADOR") return "Visualizador";
  if (n === "PRESTADOR_REMOCAO") return "Prestador de remoção";
  return "Gestor de pista";
}

export function actorCanAccessAdminModules(actor: PatioActor): boolean {
  return actor.role === "ADM";
}

export function actorCanManagePatio(actor: PatioActor): boolean {
  return actor.role === "ADM" || actor.role === "GESTOR_PISTA";
}

export function actorCanInspect(actor: PatioActor): boolean {
  return actor.role === "ADM" || actor.role === "GESTOR_PISTA" || actor.role === "VISTORIADOR";
}

export function actorRequiresInspectorIdentification(actor: PatioActor): boolean {
  return actor.role === "VISTORIADOR";
}

/** Escrita geral (não inclui as 3 operações do Gestor de pista). */
export function actorCanWrite(actor: PatioActor): boolean {
  return actor.role !== "VISUALIZADOR" && actor.role !== "GESTOR_PISTA" && actor.role !== "PRESTADOR_REMOCAO";
}

export function actorCanInspectWrite(actor: PatioActor): boolean {
  return actor.role === "ADM" || actor.role === "GESTOR_PISTA" || actor.role === "VISTORIADOR";
}

export function actorCanRegisterVehicleEntry(actor: PatioActor): boolean {
  return actor.role === "ADM" || actor.role === "GESTOR_PISTA";
}

export function actorCanConfirmPhysicalExit(actor: PatioActor): boolean {
  return actor.role === "ADM" || actor.role === "GESTOR_PISTA";
}

export function actorCanMutateOperationalFlow(actor: PatioActor): boolean {
  return actor.role === "ADM";
}

/** Visualizador e Gestor de pista não vêem nem mutam financeiro. O prestador de remoção também fica de fora. */
export function actorCanAccessFinance(actor: PatioActor): boolean {
  return actor.role !== "VISUALIZADOR" && actor.role !== "GESTOR_PISTA" && actor.role !== "PRESTADOR_REMOCAO";
}

export function actorCanViewInspections(actor: PatioActor): boolean {
  return actorCanInspect(actor) || actor.role === "VISUALIZADOR";
}

function isMissingTableError(msg: string): boolean {
  return /relation|schema cache|does not exist|PGRST205|42P01/i.test(msg || "");
}

export async function resolvePatioActor(
  admin: SupabaseClient,
  authUserId: string
): Promise<PatioActor> {
  const uid = String(authUserId || "").trim();
  const { data: rows, error } = await admin
    .from("track_managers")
    .select("owner_user_id, role")
    .eq("user_id", uid)
    .limit(1);

  if (error && !isMissingTableError(error.message || "")) {
    return { authUserId: uid, ownerUserId: uid, role: "ADM", delegatedRole: null };
  }

  const data = Array.isArray(rows) ? rows[0] : rows;
  if (data?.owner_user_id) {
    const delegatedRole = normalizeTrackManagerRole(data.role);
    const role: PatioActorRole =
      delegatedRole === "VISTORIADOR"
        ? "VISTORIADOR"
        : delegatedRole === "VISUALIZADOR"
          ? "VISUALIZADOR"
          : delegatedRole === "PRESTADOR_REMOCAO"
            ? "PRESTADOR_REMOCAO"
            : "GESTOR_PISTA";
    return {
      authUserId: uid,
      ownerUserId: String(data.owner_user_id),
      role,
      delegatedRole,
    };
  }

  return { authUserId: uid, ownerUserId: uid, role: "ADM", delegatedRole: null };
}

export async function userCanInspectPatio(
  admin: SupabaseClient,
  inspectorUserId: string,
  ownerUserId: string
): Promise<boolean> {
  const inspector = String(inspectorUserId || "").trim();
  const owner = String(ownerUserId || "").trim();
  if (!inspector || !owner) return false;
  if (inspector === owner) return true;

  const { data } = await admin
    .from("track_managers")
    .select("role")
    .eq("user_id", inspector)
    .eq("owner_user_id", owner)
    .maybeSingle();

  if (!data) return false;
  return INSPECTION_ROLES.has(normalizeTrackManagerRole(data.role));
}
