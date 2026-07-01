import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await login(email, password);
      toast.success("Welcome back");
      nav(next);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (e, p) => {
    setEmail(e);
    setPassword(p);
  };

  return (
    <div className="nestro-container py-20 grid lg:grid-cols-12 gap-16" data-testid="login-page">
      <div className="lg:col-span-5 lg:col-start-2">
        <div className="label-eyebrow text-nestro-deep mb-3">Sign in</div>
        <h1 className="font-serif text-4xl md:text-5xl">Welcome back to your nest.</h1>
        <p className="text-nestro-obsidian/70 mt-4">
          Don't have an account?{" "}
          <Link to="/register" className="text-nestro-deep underline underline-offset-4" data-testid="link-register">
            Create one
          </Link>
          .
        </p>

        <form onSubmit={submit} className="mt-10 space-y-6 max-w-md" data-testid="login-form">
          <label className="block">
            <div className="label-eyebrow text-nestro-deep mb-1">Email</div>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="login-email"
              className="input-line"
              autoComplete="email"
            />
          </label>
          <label className="block">
            <div className="label-eyebrow text-nestro-deep mb-1">Password</div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="login-password"
              className="input-line"
              autoComplete="current-password"
            />
          </label>
          {err && <div className="text-sm text-red-600" data-testid="login-error">{err}</div>}
          <button type="submit" disabled={busy} className="btn-primary" data-testid="login-submit">
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <div className="mt-10 max-w-md">
          <div className="label-eyebrow text-nestro-obsidian/60 mb-3">Demo accounts</div>
          <div className="space-y-2 text-sm">
            <button
              onClick={() => fillDemo("admin@nestro.com", "Admin@Nestro123")}
              className="block text-left hover:text-nestro-deep"
              data-testid="demo-admin"
            >
              admin@nestro.com / Admin@Nestro123
            </button>
            <button
              onClick={() => fillDemo("host@nestro.com", "Host@Nestro123")}
              className="block text-left hover:text-nestro-deep"
              data-testid="demo-host"
            >
              host@nestro.com / Host@Nestro123
            </button>
            <button
              onClick={() => fillDemo("guest@nestro.com", "Guest@Nestro123")}
              className="block text-left hover:text-nestro-deep"
              data-testid="demo-guest"
            >
              guest@nestro.com / Guest@Nestro123
            </button>
          </div>
        </div>
      </div>

      <div className="hidden lg:block lg:col-span-5">
        <div className="aspect-[4/5] overflow-hidden">
          <img
            src="https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?crop=entropy&cs=srgb&fm=jpg&w=900&q=85"
            alt=""
            className="w-full h-full object-cover"
          />
        </div>
      </div>
    </div>
  );
}
