import { beforeEach, describe, expect, it, vi } from "vitest";

import { authApi } from "./auth";
import { apiClient } from "./core";

const sdk = vi.hoisted(() => ({
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  getSession: vi.fn(),
  signOut: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("@/config/runtime", () => ({ isSupabaseAuthMode: true }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: sdk }) }));

describe("Supabase email authentication", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  });

  it("waits for email confirmation if signup does not issue a session", async () => {
    sdk.signUp.mockResolvedValue({ data: { session: null } });
    const credentials = { email: "test@example.invalid", password: "password" };
    const names = { firstName: "First", lastName: "Last" };
    const result = await authApi.register({ ...credentials, ...names });
    expect(result.confirmationRequired).toBe(true);
    expect(sdk.signUp).toHaveBeenCalledWith({
      ...credentials, options: { data: names, emailRedirectTo: location.origin + "/login" },
    });
  });

  it("reads refreshed tokens and never falls back to the previous provider", async () => {
    apiClient.setAuthToken("legacy");
    sdk.getSession.mockResolvedValueOnce({ data: { session: { access_token: "new" } } });
    expect(await apiClient.getAuthToken()).toBe("new");
    sdk.getSession.mockResolvedValueOnce({ data: { session: null } });
    expect(await authApi.getSession()).toEqual({ authenticated: false, user: null });
  });

  it("propagates a rejected login and uses the selected sign-out scope", async () => {
    sdk.signInWithPassword.mockResolvedValue({ error: new Error("Invalid credentials") });
    await expect(authApi.login({ email: "test@example.invalid", password: "bad" }))
      .rejects.toThrow("Invalid credentials");
    sdk.signOut.mockResolvedValue({ error: null });
    await authApi.logout();
    await authApi.logoutAll();
    expect(sdk.signOut.mock.calls).toEqual([[{ scope: "local" }], [{ scope: "global" }]]);
  });
});
