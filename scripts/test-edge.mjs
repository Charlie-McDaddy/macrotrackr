// Run against a disposable Postgres database with the CI auth.users fixture.
// The real function and SQL run under Deno. Only the Auth HTTP service is simulated.
import assert from "node:assert/strict";
import postgres from "postgres";

const url = Deno.env.get("TEST_POSTGRES_URL");
if (!url) throw new Error("Set TEST_POSTGRES_URL to a disposable test database");
const db = postgres(url, { max: 1 });
Deno.env.set("SUPABASE_URL", "https://auth.invalid");
Deno.env.set("SUPABASE_DB_URL", url);
Deno.env.set("SUPABASE_ANON_KEY", "test-only");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-admin");

const users = [crypto.randomUUID(), crypto.randomUUID()].map(id => ({
  id, email: id + "@example.invalid", raw_user_meta_data: { firstName: "Test", lastName: "User" },
}));
const [alice, bob] = users;
const original = globalThis.fetch;
globalThis.fetch = async (uri, options) => {
  if (uri === "https://auth.invalid/auth/v1/user") {
    const user = users.find(u => options.headers.authorization === "Bearer " + u.id);
    return user ? Response.json(user) : new Response(null, { status: 401 });
  }
  assert.equal(uri, "https://auth.invalid/auth/v1/admin/users/" + alice.id);
  assert.equal(options.method, "DELETE");
  assert.equal(options.headers.apikey, "test-admin");
  await db`DELETE FROM auth.users WHERE id = ${alice.id}`;
  return Response.json({});
};

try {
  const { handleRequest } = await import("../supabase/functions/api/bundle.js");
  async function api(user, path, method = "GET", body, status = 200) {
    const request = new Request("http://localhost/functions/v1/api/" + path, {
      headers: { authorization: "Bearer " + user.id, "content-type": "application/json" },
      method, body: JSON.stringify(body),
    });
    const response = await handleRequest(request);
    const result = await response.json();
    assert.equal(response.status, status, path + " " + JSON.stringify(result));
    return result;
  }
  await db`INSERT INTO auth.users ${db(users)}`;
  await api({ id: "unknown" }, "user/me", "GET", undefined, 401);
  assert.equal((await api(alice, "auth/session")).user.email, alice.email);
  assert.equal((await api(bob, "user/me")).email, bob.email);
  const date = new Date().toISOString().slice(0, 10);
  const meal = { protein: 20.5, carbs: 32, fats: 8, mealType: "lunch", entryDate: date, entryTime: "12:01" };
  const created = await api(alice, "macros/", "POST", meal);
  assert.equal(created.protein, meal.protein);
  await api(alice, "macros/partial-days/" + date, "PUT", { partial: true });
  const path = "macros/partial-days?startDate=" + date + "&endDate=" + date;
  await Promise.all([alice, bob, bob, alice].map(async user => {
    assert.deepEqual((await api(user, path)).dates, user === alice ? [date] : []);
  }));
  // Prove RLS also filters a query that omits its application-level WHERE.
  await db.begin(async tx => {
    await tx`SET LOCAL ROLE macrotrackr_edge`;
    await tx`SELECT set_config('macrotrackr.auth_id', ${bob.id}, true)`;
    const visible = await tx`SELECT email FROM macrotrackr.users`;
    assert.deepEqual(visible.map(row => row.email), [bob.email]);
    assert.equal((await tx`SELECT * FROM macrotrackr.macro_entries`).length, 0);
  });
  await api(alice, "user/me", "DELETE");
  assert.equal((await db`SELECT id FROM macrotrackr.users WHERE auth_id = ${alice.id}`).length, 0);
  assert.equal((await db`SELECT id FROM macrotrackr.macro_entries WHERE id = ${created.id}`).length, 0);
  console.log("Edge auth, meal writes, isolation, RLS and deletion passed.");
} finally {
  globalThis.fetch = original;
  await db`DELETE FROM auth.users WHERE id IN (${alice.id}, ${bob.id})`;
  await db.end();
}
