import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { Star, MapPin, ArrowRight, Search, Calendar as CalIcon, Users } from "lucide-react";

const HERO_IMG =
  "https://images.pexels.com/photos/13203188/pexels-photo-13203188.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=900&w=1600";

const TYPES = [
  { key: "all", label: "All stays" },
  { key: "beach", label: "Beach" },
  { key: "cabin", label: "Cabin" },
  { key: "loft", label: "Loft" },
  { key: "villa", label: "Villa" },
  { key: "apartment", label: "Apartment" },
  { key: "cottage", label: "Cottage" },
];

function SearchBar() {
  const nav = useNavigate();
  const [where, setWhere] = useState("");
  const [checkin, setCheckin] = useState("");
  const [checkout, setCheckout] = useState("");
  const [guests, setGuests] = useState(2);

  const submit = (e) => {
    e?.preventDefault();
    const params = new URLSearchParams();
    if (where) params.set("location", where);
    if (checkin) params.set("check_in", checkin);
    if (checkout) params.set("check_out", checkout);
    if (guests) params.set("guests", String(guests));
    nav(`/listings?${params.toString()}`);
  };

  return (
    <form
      onSubmit={submit}
      data-testid="home-search-bar"
      className="bg-white border border-nestro-stone shadow-2xl w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-[1.4fr,1fr,1fr,0.7fr,auto] gap-0 divide-y md:divide-y-0 md:divide-x divide-nestro-stone"
    >
      <label className="px-6 py-4 group">
        <div className="label-eyebrow text-nestro-deep flex items-center gap-2">
          <MapPin size={12} strokeWidth={1.5} /> Where
        </div>
        <input
          data-testid="search-location-input"
          className="input-line mt-1 border-none p-0"
          placeholder="Try Malibu, Kyoto, Aspen…"
          value={where}
          onChange={(e) => setWhere(e.target.value)}
        />
      </label>
      <label className="px-6 py-4">
        <div className="label-eyebrow text-nestro-deep flex items-center gap-2">
          <CalIcon size={12} strokeWidth={1.5} /> Check in
        </div>
        <input
          type="date"
          data-testid="search-checkin-input"
          className="input-line mt-1 border-none p-0"
          value={checkin}
          onChange={(e) => setCheckin(e.target.value)}
        />
      </label>
      <label className="px-6 py-4">
        <div className="label-eyebrow text-nestro-deep flex items-center gap-2">
          <CalIcon size={12} strokeWidth={1.5} /> Check out
        </div>
        <input
          type="date"
          data-testid="search-checkout-input"
          className="input-line mt-1 border-none p-0"
          value={checkout}
          onChange={(e) => setCheckout(e.target.value)}
        />
      </label>
      <label className="px-6 py-4">
        <div className="label-eyebrow text-nestro-deep flex items-center gap-2">
          <Users size={12} strokeWidth={1.5} /> Guests
        </div>
        <input
          type="number"
          min={1}
          max={20}
          data-testid="search-guests-input"
          className="input-line mt-1 border-none p-0"
          value={guests}
          onChange={(e) => setGuests(parseInt(e.target.value || "1"))}
        />
      </label>
      <button
        type="submit"
        data-testid="search-submit-btn"
        className="bg-nestro-deep text-white px-8 hover:bg-nestro-obsidian transition-colors flex items-center justify-center gap-2"
      >
        <Search size={16} strokeWidth={1.5} />
        <span className="label-eyebrow">Search</span>
      </button>
    </form>
  );
}

function ListingCard({ l, index = 0 }) {
  return (
    <Link
      to={`/listings/${l.id}`}
      data-testid={`listing-card-${l.id}`}
      className="group block fade-in"
      style={{ animationDelay: `${index * 60}ms` }}
    >
      <div className="image-zoom aspect-[4/3] bg-nestro-stone">
        <img
          src={l.images?.[0]}
          alt={l.title}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>
      <div className="pt-4 flex items-start justify-between gap-3">
        <div>
          <div className="label-eyebrow text-nestro-obsidian/60 mb-1">{l.country}</div>
          <h3 className="font-serif text-xl text-nestro-obsidian leading-tight group-hover:text-nestro-deep transition-colors">
            {l.title}
          </h3>
          <div className="text-sm text-nestro-obsidian/70 mt-1">{l.city}</div>
        </div>
        <div className="flex items-center gap-1 text-sm">
          <Star size={14} className="fill-nestro-terracotta text-nestro-terracotta" />
          <span className="font-medium">{(l.rating_avg || 0).toFixed(2)}</span>
        </div>
      </div>
      <div className="pt-3 flex items-baseline gap-2">
        <span className="font-serif text-2xl text-nestro-obsidian">${l.price_per_night}</span>
        <span className="text-xs text-nestro-obsidian/60">/ night</span>
      </div>
    </Link>
  );
}

export default function HomePage() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/listings", { params: { limit: 8 } })
      .then(({ data }) => setListings(data))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div data-testid="home-page">
      {/* Hero */}
      <section className="relative">
        <div className="relative h-[80vh] min-h-[600px] overflow-hidden">
          <img src={HERO_IMG} alt="Nestro hero" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-nestro-obsidian/40" />
          <div className="absolute inset-0 flex flex-col justify-center">
            <div className="nestro-container">
              <div className="max-w-3xl">
                <div className="label-eyebrow text-white/80 mb-6">Nestro — Network of Exceptional Stays</div>
                <h1 className="font-serif text-white text-5xl sm:text-6xl md:text-7xl leading-[1.05] tracking-tight">
                  Find your nest, <br />
                  <span className="italic">anywhere on earth.</span>
                </h1>
                <p className="mt-6 text-white/85 max-w-xl text-lg leading-relaxed">
                  Architect-designed homes, quiet retreats, and cinematic city lofts —
                  curated for people who stay deliberately.
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="nestro-container -mt-12 relative z-10">
          <SearchBar />
        </div>
      </section>

      {/* Type filter strip */}
      <section className="nestro-container pt-24">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-nestro-stone pb-6">
          {TYPES.map((t) => (
            <Link
              key={t.key}
              to={`/listings${t.key !== "all" ? `?type=${t.key}` : ""}`}
              data-testid={`type-chip-${t.key}`}
              className="label-eyebrow hover:text-nestro-deep transition-colors text-nestro-obsidian/70"
            >
              {t.label}
            </Link>
          ))}
        </div>
      </section>

      {/* Editorial split */}
      <section className="nestro-container pt-20">
        <div className="grid md:grid-cols-12 gap-10 items-end">
          <div className="md:col-span-5">
            <div className="label-eyebrow text-nestro-deep">Featured</div>
            <h2 className="font-serif text-4xl md:text-5xl mt-3 text-nestro-obsidian leading-tight">
              The shortlist, <br /> handpicked this week.
            </h2>
          </div>
          <div className="md:col-span-7 md:pl-10">
            <p className="text-nestro-obsidian/75 leading-relaxed text-lg">
              Eight stays we'd book ourselves. Each one chosen for its sense of
              place — the cedar smell of a Banff cabin, the soft afternoon light in a
              Berlin atelier, the Pacific crashing under a Malibu deck.
            </p>
          </div>
        </div>
      </section>

      {/* Listings grid */}
      <section className="nestro-container pt-12 pb-24">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-12">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="aspect-[4/3] bg-nestro-stone/60 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-12">
            {listings.map((l, i) => (
              <ListingCard l={l} index={i} key={l.id} />
            ))}
          </div>
        )}

        <div className="mt-16 flex justify-center">
          <Link to="/listings" className="btn-secondary" data-testid="home-view-all-btn">
            View all stays <ArrowRight size={14} />
          </Link>
        </div>
      </section>

      {/* CTA host */}
      <section className="bg-nestro-obsidian text-white">
        <div className="nestro-container py-24 grid md:grid-cols-12 gap-10 items-center">
          <div className="md:col-span-7">
            <div className="label-eyebrow text-nestro-terracotta">Become a host</div>
            <h2 className="font-serif text-4xl md:text-6xl mt-3 leading-tight">
              Open your door. <br />
              <span className="italic text-nestro-stone/90">Earn on your terms.</span>
            </h2>
            <p className="mt-6 text-white/75 max-w-xl text-lg leading-relaxed">
              List your home in minutes. Set your nightly rate. We handle the rest —
              bookings, payments, and a guest community that respects your space.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link to="/host/new" data-testid="cta-list-place" className="btn-primary bg-white text-nestro-obsidian hover:bg-nestro-stone hover:text-nestro-obsidian">
                List your place <ArrowRight size={14} />
              </Link>
              <Link to="/host" className="btn-ghost text-white hover:opacity-80" data-testid="cta-host-dashboard">
                Host dashboard
              </Link>
            </div>
          </div>
          <div className="md:col-span-5">
            <div className="aspect-[4/5] overflow-hidden">
              <img
                src="https://images.pexels.com/photos/7446961/pexels-photo-7446961.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=900&w=720"
                alt="Travelers"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
