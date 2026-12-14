import { Elysia } from "elysia";
import { WebStandardAdapter } from "elysia/adapter/web-standard";
import postgres from "postgres";
import { Postgres, type QueryClient } from "../../../backend/src/db/postgres";
import { handleError } from "../../../backend/src/lib/http/responses";
import { goalRoutes } from "../../../backend/src/modules/goals/routes";
import { habitRoutes } from "../../../backend/src/modules/habits/routes";
import { macroRoutes } from "../../../backend/src/modules/macros/routes";
import { reportingRoutes } from "../../../backend/src/modules/reporting/routes";
import { savedMealRoutes } from "../../../backend/src/modules/saved-meals/routes";
import { userRoutes } from "../../../backend/src/modules/user/routes";

declare const Deno: { env: { get(name: string): string | undefined } };

function required(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

const auth = required("SUPABASE_URL") + "/auth/v1";
const anonKey = required("SUPABASE_ANON_KEY");
const pool = postgres(required("SUPABASE_DB_URL"), {
  prepare: false, max: 2, idle_timeout: 10, connect_timeout: 10,
});

// Scope role, schema and identity to the transaction, including when using
// Supavisor. A recycled connection must never retain a previous user's UUID.
function databaseFor(id: string) {
  async function begin<T>(operation: (client: QueryClient) => Promise<T>) {
    const result = await pool.begin(async (tx) => {
      await tx`SET LOCAL ROLE macrotrackr_edge`;
      await tx`SET LOCAL search_path = macrotrackr, pg_catalog`;
      await tx`SELECT set_config('macrotrackr.auth_id', ${id}, true)`;
      const value = await operation({ unsafe: (sql, params) => tx.unsafe(sql, params) });
      return { value };
    });
    return result.value;
  }
  return new Postgres({
    begin,
    unsafe: (sql, params) => begin(async client => await client.unsafe(sql, params)),
    close: async () => {}, // shared isolate pool
  });
}

async function removeIdentity(id: string) {
  const key = required("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(`${auth}/admin/users/${id}`, {
    method: "DELETE", headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!response.ok) throw new Error("Account deletion failed");
}

type Identity = { id: number; email: string; first_name: string; last_name: string };
const requests = new WeakMap<Request, { db: Postgres; account: Identity; id: string }>();
const app = new Elysia({ adapter: WebStandardAdapter })
  .derive(({ request }) => {
    const { db, account, id } = requests.get(request)!;
    const user = {
      userId: account.id, providerUserId: id, authProvider: "supabase",
      email: account.email, firstName: account.first_name, lastName: account.last_name,
    };
    return { db, user, authenticatedUser: user, deleteSupabaseAccount: () => removeIdentity(id) };
  })
  .get("/api/auth/session", ({ user }) => ({
    authenticated: true,
    user: { id: user.userId, email: user.email, firstName: user.firstName, lastName: user.lastName },
  }))
  .use(userRoutes).use(macroRoutes).use(goalRoutes).use(habitRoutes)
  .use(reportingRoutes).use(savedMealRoutes)
  .onError(({ error, code, set }) => {
    if (code === "NOT_FOUND") return Response.json({ message: "Not found" }, { status: 404 });
    if (code === "VALIDATION" || code === "PARSE") {
      return Response.json({ message: "Invalid request" }, { status: 400 });
    }
    const context = { status: 500 };
    const body = handleError(error, context);
    set.status = context.status;
    return body;
  });

async function dispatch(request: Request) {
  const authorization = request.headers.get("authorization");
  const unauthorized = () => Response.json({ message: "Sign in required" }, { status: 401 });
  if (!authorization?.startsWith("Bearer ")) return unauthorized();
  const result = await fetch(auth + "/user", { headers: { apikey: anonKey, authorization } });
  if (!result.ok) return unauthorized();
  const { id, email, is_anonymous } = await result.json();
  if (!id || !email || is_anonymous) return unauthorized();

  const db = databaseFor(id);
  const account = await db.query(
    "SELECT id, email, first_name, last_name FROM users WHERE auth_id = ?"
  ).get(id) as Identity | undefined;
  if (!account) return Response.json({ message: "Profile not provisioned" }, { status: 403 });
  const url = new URL(request.url);
  url.pathname = url.pathname.replace(/^\/functions\/v1\//, "/");
  const routed = new Request(url, request);
  requests.set(routed, { db, account, id });
  return app.fetch(routed);
}

export async function handleRequest(request: Request) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Cache-Control": "private, no-store",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  try {
    const response = await dispatch(request);
    const output = new Response(response.body, response);
    for (const [key, value] of Object.entries(headers)) output.headers.set(key, value);
    return output;
  } catch (error) {
    console.error("API unavailable", error instanceof Error ? error.name : "Unknown");
    return Response.json({ message: "API unavailable" }, { status: 503, headers });
  }
}
