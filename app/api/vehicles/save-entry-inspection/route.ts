import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { verifyInspectorSessionToken } from "@/lib/inspector-session";
import { actorCanInspectWrite, actorRequiresInspectorIdentification, resolvePatioActor } from "@/lib/patio-actor";
import { extractBearerToken, getUserIdFromAccessToken } from "@/lib/user-authorization";
import {
  resolveInspectorDisplayName,
  resolveVehicleOwnerUserId,
  saveVehicleEntryInspectionProgress,
} from "@/lib/vehicle-entry-inspection";

type Body = {
  access_token?: string;
  inspector_token?: string;
  vehicle_id?: string;
  form_extras?: Record<string, unknown>;
  general_notes?: string;
  items?: {
    category: string;
    item_key: string;
    item_label: string;
    classification: string;
  }[];
};

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: "Servidor não configurado." }, { status: 500 });
  }

  let body: Body = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  const token =
    (body.access_token || "").trim() ||
    extractBearerToken(request.headers.get("authorization")) ||
    null;
  if (!token) return NextResponse.json({ error: "Sessão em falta." }, { status: 401 });

  const { userId, error: tokenErr } = await getUserIdFromAccessToken(supabaseUrl, serviceRoleKey, token);
  if (!userId) return NextResponse.json({ error: tokenErr || "Sessão inválida." }, { status: 401 });

  const vehicleId = (body.vehicle_id || "").trim();
  if (!vehicleId) return NextResponse.json({ error: "Veículo em falta." }, { status: 400 });

  const admin = getSupabaseAdmin();
  const actor = await resolvePatioActor(admin, userId);
  if (!actorCanInspectWrite(actor)) {
    return NextResponse.json({ error: "Este perfil não pode realizar ou alterar vistorias." }, { status: 403 });
  }
  const { ownerUserId } = await resolveVehicleOwnerUserId(admin, userId);

  let inspectorUserId = actor.authUserId;
  let inspectorName = await resolveInspectorDisplayName(admin, inspectorUserId);
  const inspectorToken = String(body.inspector_token || "").trim();
  if (actorRequiresInspectorIdentification(actor) || inspectorToken) {
    if (!inspectorToken) {
      return NextResponse.json(
        { error: "Identifique o vistoriador com usuário e senha antes de salvar a vistoria." },
        { status: 401 }
      );
    }
    const verified = verifyInspectorSessionToken(inspectorToken, ownerUserId);
    if (!verified.ok) return NextResponse.json({ error: verified.error }, { status: 401 });
    inspectorUserId = verified.payload.iid;
    inspectorName = (verified.payload.n || "").trim() || (await resolveInspectorDisplayName(admin, inspectorUserId));
  }

  const { data, error } = await saveVehicleEntryInspectionProgress(admin, {
    ownerUserId,
    vehicleId,
    inspectorUserId,
    inspectorName,
    inspectionVariant: "LAUDO",
    formExtras: body.form_extras || {},
    generalNotes: body.general_notes || "",
    diagramMarkers: [],
    items: (body.items || []).map((it) => ({
      category: String(it.category || ""),
      item_key: String(it.item_key || ""),
      item_label: String(it.item_label || ""),
      classification: String(it.classification || "") as "BOM",
    })),
    damages: [],
  });

  if (error || !data) {
    return NextResponse.json({ error: error || "Erro ao salvar a vistoria." }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    inspection_id: data.inspection_id,
    inspection_number: data.inspection_number,
    inspector_name: inspectorName,
    saved_at: new Date().toISOString(),
  });
}
