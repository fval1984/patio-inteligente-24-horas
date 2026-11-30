import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import {
  isTechnicalAuthEmail,
  listAuthUsers,
  normalizeUsername,
  pickAuthUserForUsername,
  usernameRejection,
  type AuthUserLite,
} from "@/lib/username-auth";

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      { error: "Login no servidor não configurado (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)." },
      { status: 500 }
    );
  }

  let body: { username?: string; password?: string } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  const usernameRaw = String(body.username || "");
  const password = String(body.password || "");
  const rejected = usernameRejection(usernameRaw);
  if (rejected) return NextResponse.json({ error: rejected }, { status: 400 });
  if (password.length < 6) {
    return NextResponse.json({ error: "Usuário ou senha incorretos." }, { status: 401 });
  }
  const username = normalizeUsername(usernameRaw);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let mappedId: string | null = null;
  const mapped = await admin.from("user_usernames").select("user_id").eq("username", username).maybeSingle();
  if (!mapped.error && mapped.data?.user_id) mappedId = String(mapped.data.user_id);

  let chosen: AuthUserLite | null = null;
  if (mappedId) {
    const byId = await admin.auth.admin.getUserById(mappedId);
    if (byId.data?.user?.id) {
      chosen = {
        id: byId.data.user.id,
        email: byId.data.user.email,
        user_metadata: byId.data.user.user_metadata,
      };
    }
  }
  if (!chosen) {
    let users: AuthUserLite[] = [];
    try {
      users = await listAuthUsers(supabaseUrl, serviceRoleKey);
    } catch {
      return NextResponse.json({ error: "Não foi possível localizar o usuário agora. Tente de novo." }, { status: 503 });
    }
    const picked = pickAuthUserForUsername(username, users, mappedId);
    if (picked.ambiguous) {
      return NextResponse.json(
        { error: "Há mais de uma conta com este nome. O responsável precisa definir um usuário único." },
        { status: 409 }
      );
    }
    chosen = picked.user;
  }
  if (!chosen?.email) {
    return NextResponse.json({ error: "Usuário ou senha incorretos." }, { status: 401 });
  }

  const apiKey = anonKey || serviceRoleKey;
  const tokenResp = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ email: chosen.email, password }),
  });
  const tokenJson: { access_token?: string; refresh_token?: string } = await tokenResp.json().catch(() => ({}));
  if (!tokenResp.ok || !tokenJson.access_token || !tokenJson.refresh_token) {
    return NextResponse.json({ error: "Usuário ou senha incorretos." }, { status: 401 });
  }

  const meta = chosen.user_metadata || {};
  const contactEmail =
    (typeof meta.contact_email === "string" && meta.contact_email) ||
    (isTechnicalAuthEmail(chosen.email) ? null : chosen.email);
  if (String(meta.username || "") !== username || (!meta.contact_email && contactEmail)) {
    await admin.auth.admin.updateUserById(chosen.id, {
      user_metadata: {
        username,
        ...(contactEmail ? { contact_email: contactEmail } : {}),
      },
    });
  }
  if (!mapped.error) {
    await admin.from("user_usernames").upsert(
      {
        user_id: chosen.id,
        username,
        contact_email: contactEmail,
      },
      { onConflict: "user_id" }
    );
  }

  return NextResponse.json({
    access_token: tokenJson.access_token,
    refresh_token: tokenJson.refresh_token,
    username,
  });
}
