import { useEffect, useState } from "react";

import { supabaseAuth } from "@/api/supabase";
import TextField from "@/components/form/TextField";
import Button from "@/components/ui/Button";
import AuthPageShell from "@/features/auth/components/AuthPageShell";

export function SupabaseReset() {
  const [recovery, setRecovery] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const { data } = supabaseAuth().onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "INITIAL_SESSION" && session)) {
        setRecovery(true);
      }
    });

    return () => data.subscription.unsubscribe();
  }, []);

  async function submit() {
    setPending(true);
    try {
      const auth = supabaseAuth();
      const { error } = recovery
        ? await auth.updateUser({ password })
        : await auth.resetPasswordForEmail(email.trim(), {
            redirectTo: location.origin + "/reset-password",
          });
      if (error) throw error;
      if (recovery) {
        location.replace("/home");
      } else {
        setMessage("If an account exists, check your inbox for a reset link.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthPageShell title="Reset your password" description={recovery ? "Choose a new password." : "Enter the email you use to sign in."}>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        {recovery ? (
          <TextField label="New password" type="password" value={password} onChange={setPassword} required autoComplete="new-password" />
        ) : (
          <TextField label="Email" type="email" value={email} onChange={setEmail} required autoComplete="email" />
        )}
        <Button type="submit" fullWidth isLoading={pending}>
          {recovery ? "Save password" : "Send reset link"}
        </Button>
        <p role="status">{message}</p>
        <a href="/login" className="text-primary">Back to sign in</a>
      </form>
    </AuthPageShell>
  );
}
