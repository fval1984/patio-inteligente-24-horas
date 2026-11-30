import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { createPendingUserAccount } from "@/lib/user-authorization";
import {
  listAuthUsers,
  normalizeUsername,
  pickAuthUserForUsername,
  technicalAuthEmail,
  usernameRejection,
} from "@/lib/username-auth";

/**
 * Cria conta no Auth com service role e e-mail técnico já confirmado.
 * O login é o nome de usuário. O e-mail de contato não autentica.
 */
export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      {
        error: "Cadastro no servidor não configurado (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY na Vercel).",
      },
      { status: 500 }
    );
  }

  let body: { loginRaw?: string; password?: string; contact_email?: string } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  const loginRaw = (body.loginRaw || "").trim();
  const password = (body.password || "").trim();
  const rejected = usernameRejection(loginRaw);
  if (!loginRaw || !password) {
    return NextResponse.json({ error: "Informe o usuário e a senha." }, { status: 400 });
  }
  if (rejected) return NextResponse.json({ error: rejected }, { status: 400 });
  if (password.length < 6) {
    return NextResponse.json({ error: "A senha deve ter pelo menos 6 caracteres." }, { status: 400 });
  }

  const username = normalizeUsername(loginRaw);
  try {
    const users = await listAuthUsers(supabaseUrl, serviceRoleKey);
    const picked = pickAuthUserForUsername(username, users);
    if (picked.user || picked.ambiguous) {
      return NextResponse.json({ error: "Este nome de usuário já está em uso." }, { status: 409 });
    }
  } catch {
    return NextResponse.json({ error: "Não foi possível conferir se o usuário já existe. Tente de novo." }, { status: 503 });
  }

  const email = technicalAuthEmail(username);
  const adminResp = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { username, display_name: username },
    }),
  });

  const adminJson: { user?: { id?: string }; id?: string; msg?: string; message?: string; error?: string; error_description?: string } =
    await adminResp.json().catch(() => ({}));
  if (!adminResp.ok) {
    const msg = adminJson?.msg || adminJson?.message || adminJson?.error || adminJson?.error_description || "Não foi possível criar a conta.";
    return NextResponse.json({ error: msg }, { status: adminResp.status });
  }

  const userId = adminJson?.user?.id || adminJson?.id || null;
  if (!userId) {
    return NextResponse.json({ error: "Conta criada, mas o servidor não devolveu o ID do usuário." }, { status: 500 });
  }

  try {
    const admin = getSupabaseAdmin();
    await admin.from("user_usernames").upsert(
      { user_id: userId, username, contact_email: null },
      { onConflict: "user_id" }
    );
    const pending = await createPendingUserAccount(admin, userId);
    if (pending.error) console.warn("register: user_accounts", pending.error);
  } catch (e) {
    console.warn("register: user_accounts skip", e);
  }

  return NextResponse.json({
    user_id: userId,
    username,
    authorization_status: "AGUARDANDO_AUTORIZACAO",
  });
}

export async function GET() {
  return NextResponse.json(
    { ok: true, route: "register", hint: "POST JSON { loginRaw, password } — cria usuário confirmado. O login é o nome de usuário." },
    { status: 200 }
  );
}
