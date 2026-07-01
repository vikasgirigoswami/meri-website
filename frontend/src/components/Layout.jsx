import React, { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Menu, X, User, Compass, Plus, LogOut, Briefcase } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function LogoMark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M32 4C19.3 4 9 14.3 9 27c0 14.5 17.5 28.5 21.4 31.4a2.6 2.6 0 0 0 3.2 0C37.5 55.5 55 41.5 55 27 55 14.3 44.7 4 32 4Z"
        stroke="#1B3A6B"
        strokeWidth="3"
        fill="none"
      />
      <path d="M20 31 32 21l12 10v11H20V31Z" fill="#1B3A6B" />
      <rect x="29" y="33" width="6" height="6" fill="#F8F7F4" />
    </svg>
  );
}

export function NestroLogo() {
  return (
    <Link to="/" className="flex items-center gap-2 group" data-testid="nestro-logo">
      <LogoMark />
      <div className="leading-none">
        <div className="font-serif text-2xl font-bold tracking-tight text-nestro-obsidian">
          NES<span className="text-nestro-deep">T</span>RO
        </div>
        <div className="label-eyebrow text-nestro-deep mt-0.5 hidden sm:block">
          Your Nest Anywhere
        </div>
      </div>
    </Link>
  );
}

function Header() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLink = (to, label, testId) => (
    <NavLink
      to={to}
      data-testid={testId}
      className={({ isActive }) =>
        `label-eyebrow hover:text-nestro-deep transition-colors ${
          isActive ? "text-nestro-deep" : "text-nestro-obsidian/70"
        }`
      }
    >
      {label}
    </NavLink>
  );

  return (
    <header className="sticky top-0 z-40 bg-nestro-linen/90 backdrop-blur border-b border-nestro-stone">
      <div className="nestro-container flex items-center justify-between py-5">
        <NestroLogo />

        <nav className="hidden md:flex items-center gap-10">
          {navLink("/", "Home", "nav-home")}
          {navLink("/listings", "Explore", "nav-listings")}
          {navLink("/host", "Host", "nav-host")}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {user && user !== false ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  data-testid="user-menu-trigger"
                  className="flex items-center gap-2 border border-nestro-stone px-4 py-2 hover:border-nestro-deep transition-colors"
                >
                  <User size={16} strokeWidth={1.5} />
                  <span className="text-sm font-medium">{user.name?.split(" ")[0] || "Account"}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-none w-56">
                <DropdownMenuItem
                  onClick={() => nav("/trips")}
                  data-testid="menu-trips"
                  className="cursor-pointer"
                >
                  <Compass size={14} className="mr-2" /> My Trips
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => nav("/host")}
                  data-testid="menu-host"
                  className="cursor-pointer"
                >
                  <Briefcase size={14} className="mr-2" /> Hosting
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => nav("/host/new")}
                  data-testid="menu-new-listing"
                  className="cursor-pointer"
                >
                  <Plus size={14} className="mr-2" /> List a place
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    await logout();
                    nav("/");
                  }}
                  data-testid="menu-logout"
                  className="cursor-pointer"
                >
                  <LogOut size={14} className="mr-2" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <>
              <Link to="/login" data-testid="nav-login" className="btn-ghost text-sm">
                Sign in
              </Link>
              <Link to="/register" data-testid="nav-register" className="btn-primary">
                Join Nestro
              </Link>
            </>
          )}
        </div>

        <button
          className="md:hidden p-2"
          aria-label="Toggle menu"
          data-testid="mobile-menu-toggle"
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-nestro-stone bg-nestro-linen">
          <div className="nestro-container py-4 flex flex-col gap-4">
            <Link to="/" onClick={() => setMobileOpen(false)} className="label-eyebrow">
              Home
            </Link>
            <Link to="/listings" onClick={() => setMobileOpen(false)} className="label-eyebrow">
              Explore
            </Link>
            <Link to="/host" onClick={() => setMobileOpen(false)} className="label-eyebrow">
              Host
            </Link>
            {user && user !== false ? (
              <>
                <Link to="/trips" onClick={() => setMobileOpen(false)} className="label-eyebrow">
                  My Trips
                </Link>
                <button
                  onClick={async () => {
                    await logout();
                    setMobileOpen(false);
                    nav("/");
                  }}
                  className="label-eyebrow text-left"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" onClick={() => setMobileOpen(false)} className="label-eyebrow">
                  Sign in
                </Link>
                <Link to="/register" onClick={() => setMobileOpen(false)} className="btn-primary">
                  Join Nestro
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="border-t border-nestro-stone bg-nestro-linen mt-24">
      <div className="nestro-container py-16 grid gap-12 md:grid-cols-4">
        <div className="md:col-span-2">
          <NestroLogo />
          <p className="mt-6 max-w-md text-nestro-obsidian/70 leading-relaxed">
            Nestro is a network of exceptional stays. Sharp architecture, quiet villages, sunlit
            terraces — book the place that feels like yours.
          </p>
        </div>
        <div>
          <div className="label-eyebrow text-nestro-deep mb-4">Discover</div>
          <ul className="space-y-3 text-sm">
            <li><Link to="/listings" className="hover:text-nestro-deep">Browse stays</Link></li>
            <li><Link to="/listings?type=cabin" className="hover:text-nestro-deep">Cabins</Link></li>
            <li><Link to="/listings?type=beach" className="hover:text-nestro-deep">Beach houses</Link></li>
            <li><Link to="/listings?type=loft" className="hover:text-nestro-deep">City lofts</Link></li>
          </ul>
        </div>
        <div>
          <div className="label-eyebrow text-nestro-deep mb-4">Host</div>
          <ul className="space-y-3 text-sm">
            <li><Link to="/host/new" className="hover:text-nestro-deep">List a place</Link></li>
            <li><Link to="/host" className="hover:text-nestro-deep">Host dashboard</Link></li>
            <li><Link to="/trips" className="hover:text-nestro-deep">My trips</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-nestro-stone">
        <div className="nestro-container py-6 flex items-center justify-between text-xs text-nestro-obsidian/60">
          <span>© {new Date().getFullYear()} Nestro — Your Nest Anywhere</span>
          <span className="font-mono tracking-wider">v1.0</span>
        </div>
      </div>
    </footer>
  );
}

export default function Layout() {
  return (
    <div className="min-h-screen flex flex-col bg-nestro-linen">
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
