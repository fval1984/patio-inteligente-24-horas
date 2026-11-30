import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { normalizeTrackManagerRole, resolvePatioActor } from "@/lib/patio-actor";
import {
  isContactEmail,
  isTechnicalAuthEmail,
  listAuthUsers,
  normalizeUsername,
  pickAuthUserForUsername,
} from "@/lib/username-auth";
import { activateTrackManagerAccount } from "@/lib/user-authorization";

/** Só para diagnóstico: lê `role` do JWT sem verificar assinatura. */
function jwtRoleClaimUnsafe(jwt: string): string | null {
  const t = (jwt || "").trim();
  if (!t.startsWith("eyJ")) return null;
  try {
    const parts = t.split(".");
    if (parts.length < 2) return null;
    const json = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(json) as { role?: string };
    return payload?.role || null;
  } catch {
    return null;
  }
}

type CreateTrackManagerBody = {
  email?: string;
  username?: string;
  contact_email?: string;
  password?: string;
  role?: string;
  /** JWT da sessão do dono (preferir enviar no corpo — não depender do header Authorization na Vercel). */
  access_token?: string;
  accessToken?: string;
  anon_key?: string;
};

/**
 * Login técnico único (sem e-mail real). O funcionário usa isto no campo «e-mail» do login da app.
 * Usamos o domínio reservado RFC 2606 `.invalid` — alguns projetos GoTrue rejeitam `.local`.
 */
function generateGestorLoginEmail(): string {
  return `gm_${randomBytes(16).toString("hex")}@gestor.invalid`;
}

/** Senha inicial segura (só devolvida uma vez na resposta HTTP quando gerada aqui). */
function generateGestorInitialPassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const buf = randomBytes(14);
  let out = "";
  for (let i = 0; i < 14; i++) out += chars[buf[i]! % chars.length];
  return out;
}

export type CreateTrackManagerResult = {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
};

function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null;
  if (!authHeader.toLowerCase().startsWith("bearer ")) return null;
  return authHeader.slice(7).trim() || null;
}

/** Procura usuário Auth pelo e-mail técnico (várias páginas) — só com service role. */
async function findAuthUserIdByEmail(
  supabaseUrl: string,
  serviceRoleKey: string,
  email: string
): Promise<string | null> {
  const want = email.trim().toLowerCase();
  if (!want) return null;
  let page = 1;
  const perPage = 200;
  for (let guard = 0; guard < 60; guard++) {
    const r = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=${page}&per_page=${perPage}`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        Accept: "application/json",
      },
    });
    if (!r.ok) return null;
    const j: any = await r.json().catch(() => ({}));
    const users = Array.isArray(j?.users) ? j.users : [];
    const found = users.find((u: any) => String(u?.email || "").toLowerCase() === want);
    if (found?.id) return String(found.id);
    if (users.length < perPage) break;
    page += 1;
  }
  return null;
}

function looksLikeUserAlreadyExists(adminStatus: number, adminJson: any): boolean {
  const msg = [adminJson?.msg, adminJson?.message, adminJson?.error, adminJson?.error_description]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (/password|weak|too short|at least|mínimo|mínima|invalid.*password/i.test(msg)) return false;

  const errCode = String(adminJson?.error_code || adminJson?.code || "");
  if (/user_already_exists|email_exists|already_registered/i.test(errCode)) return true;
  if (adminStatus === 409) return true;
  if (
    adminStatus === 422 &&
    /already\s*(been\s*)?registered|user\s*already|exists|duplicate|email.*already|been\s*taken/i.test(msg)
  ) {
    return true;
  }
  return false;
}

export async function runCreateTrackManager(
  method: string,
  authorization: string | null,
  body: CreateTrackManagerBody
): Promise<CreateTrackManagerResult> {
  if (method !== "POST") {
    return {
      status: 405,
      body: { error: "Method not allowed" },
      headers: { Allow: "POST" },
    };
  }

  const supabaseUrl = process.env.SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      status: 500,
      body: {
        error:
          "No servidor (Vercel) faltam SUPABASE_URL e/ou SUPABASE_SERVICE_ROLE_KEY. Vercel → Settings → Environment Variables → Production → adiciona as duas e faz Redeploy.",
      },
    };
  }

  const keyRole = jwtRoleClaimUnsafe(serviceRoleKey);
  if (keyRole === "anon") {
    return {
      status: 500,
      body: {
        error:
          "A variável SUPABASE_SERVICE_ROLE_KEY na Vercel está com a chave «anon» (pública). Tem de ser a chave «service_role» (secret) — Supabase → Project Settings → API → copie «service_role». Depois Redeploy.",
      },
    };
  }

  const token =
    (body.access_token || "").trim() ||
    (body.accessToken || "").trim() ||
    extractBearerToken(authorization) ||
    null;
  if (!token) {
    return {
      status: 401,
      body: {
        error:
          "Sessão em falta: o pedido precisa do campo JSON access_token (JWT). Atualize a página, entre de novo na conta principal e tente.",
      },
    };
  }

  /** Validação oficial do JWT com a biblioteca Supabase (evita falhas do fetch manual a /auth/v1/user). */
  let requesterId: string | null = null;
  try {
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user?.id) {
      return {
        status: 401,
        body: {
          error: `Não foi possível confirmar a sua sessão. ${error?.message || "Token inválido ou expirado."} Saia da conta, volte a entrar na conta principal e tente de novo. Se a mensagem falar de Bearer, confirme que SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY na Vercel são do mesmo projeto que em app.html.`,
        },
      };
    }
    requesterId = data.user.id;
  } catch (e: any) {
    return {
      status: 401,
      body: {
        error: `Erro ao validar sessão: ${e?.message || "desconhecido"}. Recarregue a página e entre de novo.`,
      },
    };
  }

  const requesterAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const requesterActor = await resolvePatioActor(requesterAdmin, requesterId);
  if (requesterActor.role !== "ADM") {
    return {
      status: 403,
      body: { error: "Apenas a conta principal (ADM) pode criar usuários." },
    };
  }

  const requestedRole = normalizeTrackManagerRole(body.role);
  let email = (body.email || "").trim().toLowerCase();
  const usernameInput = String(body.username || "").trim();
  const contactRaw = String(body.contact_email || "").trim();
  let password = (body.password || "").trim();
  let initialPasswordForResponse: string | undefined;
  const autoPassword = !password;
  let contactEmail: string | null = null;
  if (contactRaw) {
    if (!isContactEmail(contactRaw)) {
      return { status: 400, body: { error: "E-mail de contato inválido." } };
    }
    contactEmail = contactRaw.toLowerCase();
  }
  if (usernameInput.includes("@")) {
    return { status: 400, body: { error: "O nome de usuário não pode ser um e-mail." } };
  }
  let username = normalizeUsername(usernameInput);
  if (!username && email && isTechnicalAuthEmail(email)) {
    username = normalizeUsername(email.split("@")[0]);
  }
  if (!username && !email) {
    email = generateGestorLoginEmail();
    username = email.split("@")[0];
  }
  if (email && !isTechnicalAuthEmail(email) && !username) {
    return {
      status: 400,
      body: { error: "O acesso é criado com nome de usuário. O e-mail de contato fica no campo próprio." },
    };
  }
  if (!username || username.length < 3 || username.length > 48 || !/^[a-z0-9._-]+$/.test(username)) {
    return {
      status: 400,
      body: { error: "Nome de usuário inválido. Use de 3 a 48 caracteres: letras, números, ponto, hífen ou _." },
    };
  }
  email = `${username}@gestor.invalid`;
  const autoLogin = !String(body.username || "").trim() && !String(body.email || "").trim();

  if (!password) {
    password = generateGestorInitialPassword();
    initialPasswordForResponse = password;
  }
  if (password.length < 6) {
    return { status: 400, body: { error: "A senha deve ter pelo menos 6 caracteres (regra do Supabase)." } };
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const listed = await listAuthUsers(supabaseUrl, serviceRoleKey);
    const picked = pickAuthUserForUsername(username, listed);
    if (picked.user || picked.ambiguous) {
      return { status: 409, body: { error: "Este nome de usuário já está em uso." } };
    }
  } catch {
    return { status: 503, body: { error: "Não foi possível conferir se o usuário já existe. Tente de novo." } };
  }
  const mappedName = await adminClient.from("user_usernames").select("user_id").eq("username", username).maybeSingle();
  if (!mappedName.error && mappedName.data?.user_id) {
    return { status: 409, body: { error: "Este nome de usuário já está em uso." } };
  }

  async function rememberUsername(userId: string | null) {
    if (!userId) return;
    await adminClient.from("user_usernames").upsert(
      { user_id: userId, username, contact_email: contactEmail },
      { onConflict: "user_id" }
    );
  }

  /**
   * Sempre email_confirm: true — o usuário fica confirmado na hora e o Supabase NÃO envia
   * e-mail de confirmação (evita «email rate limit exceeded» no plano gratuito).
   * Partilhe o link da app, o login e a senha com o gestor por WhatsApp / SMS / etc.
   */
  let newUserId: string | null = null;
  /** True quando o Auth já tinha este e-mail e só ligámos em track_managers (a senha enviada não altera a conta). */
  let reusedExistingAuthUser = false;
  try {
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
        user_metadata: {
          display_name: username,
          patio_role: requestedRole,
          username,
          ...(contactEmail ? { contact_email: contactEmail } : {}),
        },
      }),
    });

    const adminJson: any = await adminResp.json().catch(() => ({}));
    if (adminResp.ok) {
      newUserId = adminJson?.user?.id || adminJson?.id || null;
      if (!newUserId) {
        return { status: 500, body: { error: "User created but id not found" } };
      }
    } else if (looksLikeUserAlreadyExists(adminResp.status, adminJson)) {
      reusedExistingAuthUser = true;
      newUserId = await findAuthUserIdByEmail(supabaseUrl, serviceRoleKey, email);
      if (!newUserId) {
        return {
          status: adminResp.status,
          body: {
            error:
              "Este nome de usuário já está no acesso, mas não foi possível localizar o cadastro. Confirme no Supabase → Authentication → Users.",
            details: adminJson?.msg || adminJson?.message || adminJson?.error,
          },
        };
      }
    } else {
      const d = adminJson?.msg || adminJson?.message || adminJson?.error || adminJson?.error_description;
      const technical =
        (typeof d === "string" ? d : null) ||
        adminJson?.error ||
        adminJson?.error_description ||
        "Falha ao criar usuário (Auth). Verifique a senha (mínimo 6 caracteres) e as políticas de e-mail no Supabase.";
      const bearerMsg = /bearer|valid bearer/i.test(String(technical));
      const hint401 =
        adminResp.status === 401 && bearerMsg
          ? " Isto costuma acontecer quando SUPABASE_SERVICE_ROLE_KEY na Vercel não é a chave «service_role» (secret) do mesmo projecto, ou tem um espaço a mais ao colar. Supabase → Settings → API."
          : "";
      return {
        status: adminResp.status,
        body: {
          error: `${technical}${hint401}`,
        },
      };
    }
  } catch (e: any) {
    return { status: 500, body: { error: e?.message || "Failed to create user" } };
  }

  await rememberUsername(newUserId);

  try {
    const activated = await activateTrackManagerAccount(adminClient, newUserId);
    if (activated.error) {
      console.warn("create-track-manager: user_accounts", activated.error);
    }
  } catch (e) {
    console.warn("create-track-manager: user_accounts skip", e);
  }

  const baseRow = {
    owner_user_id: requesterId,
    user_id: newUserId,
    email,
  };

  function insertErrorText(j: any): string {
    if (!j || typeof j !== "object") return "";
    return [j.message, j.hint, j.details, j.error, Array.isArray(j) ? j.map((x) => x?.message).join(" ") : ""]
      .filter(Boolean)
      .join(" ");
  }

  async function insertTrackManager(row: Record<string, unknown>) {
    return fetch(`${supabaseUrl}/rest/v1/track_managers`, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify([row]),
    });
  }

  try {
    let insertResp = await insertTrackManager({ ...baseRow, role: requestedRole });
    let insertJson: any = await insertResp.json().catch(() => ({}));

    if (!insertResp.ok) {
      const errText = insertErrorText(insertJson);
      const missingRoleCol =
        /'role'|\"role\"|column.*role|Could not find.*role/i.test(errText) ||
        (/PGRST204|schema cache/i.test(errText) && /role/i.test(errText));
      if (missingRoleCol) {
        if (requestedRole === "VISTORIADOR") {
          return {
            status: 400,
            body: {
              error:
                "O perfil VISTORIADOR ainda não está na base. Execute supabase/track_managers_vistoriador_role.sql no SQL Editor do Supabase e tente de novo.",
              user_id: newUserId,
            },
          };
        }
        if (requestedRole === "VISUALIZADOR") {
          return {
            status: 400,
            body: {
              error:
                "O perfil VISUALIZADOR ainda não está na base. Execute supabase/track_managers_visualizador_role.sql no SQL Editor do Supabase e tente de novo.",
              user_id: newUserId,
            },
          };
        }
        if (requestedRole === "PRESTADOR_REMOCAO") {
          return {
            status: 400,
            body: {
              error:
                "O perfil Prestador de remoção ainda não está na base. Execute supabase/remocao.sql no SQL Editor do Supabase e tente de novo.",
              user_id: newUserId,
            },
          };
        }
        insertResp = await insertTrackManager({ ...baseRow });
        insertJson = await insertResp.json().catch(() => ({}));
      } else if (/check constraint|track_managers_role_check|invalid input/i.test(errText) && requestedRole === "VISTORIADOR") {
        return {
          status: 400,
          body: {
            error:
              "O perfil VISTORIADOR ainda não está na base. Execute supabase/track_managers_vistoriador_role.sql no SQL Editor do Supabase e tente de novo.",
            user_id: newUserId,
          },
        };
      } else if (/check constraint|track_managers_role_check|invalid input/i.test(errText) && requestedRole === "VISUALIZADOR") {
        return {
          status: 400,
          body: {
            error:
              "O perfil VISUALIZADOR ainda não está na base. Execute supabase/track_managers_visualizador_role.sql no SQL Editor do Supabase e tente de novo.",
            user_id: newUserId,
          },
        };
      } else if (/check constraint|track_managers_role_check|invalid input/i.test(errText) && requestedRole === "PRESTADOR_REMOCAO") {
        return {
          status: 400,
          body: {
            error:
              "O perfil Prestador de remoção ainda não está na base. Execute supabase/remocao.sql no SQL Editor do Supabase e tente de novo.",
            user_id: newUserId,
          },
        };
      }
    }

    if (!insertResp.ok) {
      const errText = insertErrorText(insertJson) || "User created but could not insert track_manager mapping";
      if (/duplicate key|unique constraint|23505|already exists/i.test(errText)) {
        return {
          status: 200,
          body: {
            user_id: newUserId,
            email,
            username,
            already_linked: true,
            message: "Este gestor já estava associado à sua conta.",
          },
        };
      }
      return {
        status: insertResp.status,
        body: { error: errText, user_id: newUserId },
      };
    }

    return {
      status: 200,
      body: {
        user_id: newUserId,
        email,
        username,
        role: requestedRole,
        ...(autoLogin ? { generated_login: true } : {}),
        ...(autoPassword && initialPasswordForResponse && !reusedExistingAuthUser
          ? { initial_password: initialPasswordForResponse }
          : {}),
        ...(reusedExistingAuthUser
          ? {
              existing_auth_user: true,
              message:
                "Este login já existia no acesso; foi só criada a ligação de gestor. A senha indicada não altera a conta.",
            }
          : {}),
      },
    };
  } catch (e: any) {
    return { status: 500, body: { error: e?.message || "Failed to insert track_manager" } };
  }
}
