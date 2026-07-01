import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "@/lib/api";
import { Star, Filter } from "lucide-react";

const TYPES = [
  { key: "all", label: "All" },
  { key: "beach", label: "Beach" },
  { key: "cabin", label: "Cabin" },
  { key: "loft", label: "Loft" },
  { key: "villa", label: "Villa" },
  { key: "apartment", label: "Apartment" },
  { key: "cottage", label: "Cottage" },
];

export default function ListingsPage() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [maxPrice, setMaxPrice] = useState(params.get("max_price") || "");

  const location = params.get("location") || "";
  const type = params.get("type") || "all";
  const guests = params.get("guests") || "";

  const queryParams = useMemo(() => {
    const p = {};
    if (location) p.location = location;
    if (type && type !== "all") p.property_type = type;
    if (guests) p.guests = guests;
    if (maxPrice) p.max_price = maxPrice;
    return p;
  }, [location, type, guests, maxPrice]);

  useEffect(() => {
    setLoading(true);
    api
      .get("/listings", { params: queryParams })
      .then(({ data }) => setItems(data))
      .finally(() => setLoading(false));
  }, [queryParams]);

  const updateParam = (k, v) => {
    const next = new URLSearchParams(params);
    if (!v || v === "all") next.delete(k);
    else next.set(k, v);
    setParams(next);
  };

  return (
    <div className="nestro-container py-12" data-testid="listings-page">
      <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
        <div>
          <div className="label-eyebrow text-nestro-deep mb-2">Explore</div>
          <h1 className="font-serif text-4xl md:text-5xl text-nestro-obsidian">
            {location ? `Stays in ${location}` : "Every Nestro stay"}
          </h1>
          <p className="text-nestro-obsidian/70 mt-2">
            {loading ? "Searching…" : `${items.length} ${items.length === 1 ? "stay" : "stays"} available`}
          </p>
        </div>

        <div className="flex items-center gap-2 border border-nestro-stone bg-white px-4 py-2">
          <Filter size={14} strokeWidth={1.5} />
          <span className="label-eyebrow">Max</span>
          <input
            type="number"
            placeholder="∞"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            onBlur={() => updateParam("max_price", maxPrice)}
            data-testid="filter-max-price"
            className="w-20 outline-none text-sm"
          />
          <span className="text-xs text-nestro-obsidian/60">USD / night</span>
        </div>
      </div>

      {/* Type chips */}
      <div className="flex flex-wrap gap-2 pb-8 border-b border-nestro-stone">
        {TYPES.map((t) => {
          const active = type === t.key || (t.key === "all" && !type);
          return (
            <button
              key={t.key}
              data-testid={`chip-${t.key}`}
              onClick={() => updateParam("type", t.key)}
              className={`label-eyebrow px-4 py-2 border transition-colors ${
                active
                  ? "bg-nestro-deep text-white border-nestro-deep"
                  : "bg-white text-nestro-obsidian border-nestro-stone hover:border-nestro-deep"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="pt-10">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-12">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="aspect-[4/3] bg-nestro-stone/60 animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="py-24 text-center" data-testid="no-listings">
            <h2 className="font-serif text-3xl">No stays match.</h2>
            <p className="text-nestro-obsidian/60 mt-2">Try widening your search.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-12">
            {items.map((l, i) => (
              <Link
                to={`/listings/${l.id}`}
                key={l.id}
                data-testid={`listing-card-${l.id}`}
                className="group block fade-in"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <div className="image-zoom aspect-[4/3] bg-nestro-stone">
                  <img src={l.images?.[0]} alt={l.title} className="w-full h-full object-cover" loading="lazy" />
                </div>
                <div className="pt-4 flex items-start justify-between gap-3">
                  <div>
                    <div className="label-eyebrow text-nestro-obsidian/60">{l.country}</div>
                    <h3 className="font-serif text-xl mt-1 text-nestro-obsidian group-hover:text-nestro-deep transition-colors">
                      {l.title}
                    </h3>
                    <div className="text-sm text-nestro-obsidian/70 mt-1">{l.city}</div>
                  </div>
                  <div className="flex items-center gap-1 text-sm">
                    <Star size={14} className="fill-nestro-terracotta text-nestro-terracotta" />
                    <span>{(l.rating_avg || 0).toFixed(2)}</span>
                  </div>
                </div>
                <div className="pt-3 flex items-baseline gap-2">
                  <span className="font-serif text-2xl">${l.price_per_night}</span>
                  <span className="text-xs text-nestro-obsidian/60">/ night</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
