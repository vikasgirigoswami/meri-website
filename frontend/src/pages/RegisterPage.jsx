import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

export default function RegisterPage() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "guest" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const change = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await register(form);
      toast.success("Welcome to Nestro");
      nav("/");
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="nestro-container py-20 grid lg:grid-cols-12 gap-16" data-testid="register-page">
      <div className="hidden lg:block lg:col-span-5">
        <div className="aspect-[4/5] overflow-hidden">
          <img
            src="https://images.pexels.com/photos/28366031/pexels-photo-28366031.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=900&w=720"
            alt=""
            className="w-full h-full object-cover"
          />
        </div>
      </div>
      <div className="lg:col-span-6">
        <div className="label-eyebrow text-nestro-deep mb-3">Create account</div>
        <h1 className="font-serif text-4xl md:text-5xl">Join Nestro.</h1>
        <p className="text-nestro-obsidian/70 mt-4">
          Already have one?{" "}
          <Link to="/login" className="text-nestro-deep underline underline-offset-4" data-testid="link-login">
            Sign in
          </Link>
          .
        </p>

        <form onSubmit={submit} className="mt-10 space-y-6 max-w-md" data-testid="register-form">
          <label className="block">
            <div className="label-eyebrow text-nestro-deep mb-1">Name</div>
            <input
              required
              value={form.name}
              onChange={change("name")}
              data-testid="register-name"
              className="input-line"
            />
          </label>
          <label className="block">
            <div className="label-eyebrow text-nestro-deep mb-1">Email</div>
            <input
              type="email"
              required
              value={form.email}
              onChange={change("email")}
              data-testid="register-email"
              className="input-line"
            />
          </label>
          <label className="block">
            <div className="label-eyebrow text-nestro-deep mb-1">Password</div>
            <input
              type="password"
              required
              minLength={6}
              value={form.password}
              onChange={change("password")}
              data-testid="register-password"
              className="input-line"
              autoComplete="new-password"
            />
          </label>
          <div>
            <div className="label-eyebrow text-nestro-deep mb-2">I'm joining as</div>
            <div className="flex gap-2">
              {["guest", "host"].map((r) => (
                <button
                  type="button"
                  key={r}
                  onClick={() => setForm((f) => ({ ...f, role: r }))}
                  data-testid={`role-${r}`}
                  className={`label-eyebrow px-4 py-2 border ${
                    form.role === r ? "bg-nestro-deep text-white border-nestro-deep" : "border-nestro-stone"
                  }`}
                >
                  {r === "guest" ? "Traveler" : "Host"}
                </button>
              ))}
            </div>
          </div>
          {err && <div className="text-sm text-red-600" data-testid="register-error">{err}</div>}
          <button type="submit" disabled={busy} className="btn-primary" data-testid="register-submit">
            {busy ? "Creating…" : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}
