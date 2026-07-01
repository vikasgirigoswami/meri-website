import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "@/lib/api";
import { Star, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

export default function HostDashboardPage() {
  const [listings, setListings] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [{ data: ls }, { data: bs }] = await Promise.all([
      api.get("/host/listings"),
      api.get("/host/bookings"),
    ]);
    setListings(ls);
    setBookings(bs);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const remove = async (id) => {
    if (!window.confirm("Delete this listing?")) return;
    try {
      await api.delete(`/listings/${id}`);
      toast.success("Listing removed");
      await load();
    } catch {
      toast.error("Could not delete");
    }
  };

  const totalEarnings = bookings
    .filter((b) => b.payment_status === "paid")
    .reduce((s, b) => s + b.total, 0);

  return (
    <div className="nestro-container py-12" data-testid="host-dashboard">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="label-eyebrow text-nestro-deep mb-2">Hosting</div>
          <h1 className="font-serif text-4xl md:text-5xl">Your places</h1>
        </div>
        <Link to="/host/new" className="btn-primary" data-testid="host-new-btn">
          <Plus size={14} /> List a new place
        </Link>
      </div>

      <div className="grid sm:grid-cols-3 gap-6 mt-10">
        <div className="border border-nestro-stone bg-white p-6">
          <div className="label-eyebrow text-nestro-deep">Listings</div>
          <div className="font-serif text-4xl mt-2" data-testid="stat-listings">{listings.length}</div>
        </div>
        <div className="border border-nestro-stone bg-white p-6">
          <div className="label-eyebrow text-nestro-deep">Bookings</div>
          <div className="font-serif text-4xl mt-2" data-testid="stat-bookings">{bookings.length}</div>
        </div>
        <div className="border border-nestro-stone bg-white p-6">
          <div className="label-eyebrow text-nestro-deep">Confirmed earnings</div>
          <div className="font-serif text-4xl mt-2" data-testid="stat-earnings">${totalEarnings.toFixed(0)}</div>
        </div>
      </div>

      <div className="mt-14">
        <h2 className="font-serif text-3xl mb-6">Listings</h2>
        {loading ? (
          <div>Loading…</div>
        ) : listings.length === 0 ? (
          <p className="text-nestro-obsidian/70">You don't have any listings yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
            {listings.map((l) => (
              <div key={l.id} className="group" data-testid={`host-listing-${l.id}`}>
                <Link to={`/listings/${l.id}`} className="block image-zoom aspect-[4/3] bg-nestro-stone">
                  <img src={l.images?.[0]} alt="" className="w-full h-full object-cover" />
                </Link>
                <div className="pt-4 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-xl">{l.title}</h3>
                    <div className="text-sm text-nestro-obsidian/70">{l.city}, {l.country}</div>
                    <div className="text-sm mt-2">
                      <span className="font-serif text-lg">${l.price_per_night}</span>
                      <span className="text-xs text-nestro-obsidian/60"> / night</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-sm">
                    <Star size={14} className="fill-nestro-terracotta text-nestro-terracotta" />
                    {(l.rating_avg || 0).toFixed(2)}
                  </div>
                </div>
                <button
                  onClick={() => remove(l.id)}
                  data-testid={`host-listing-delete-${l.id}`}
                  className="mt-3 text-xs text-red-600 inline-flex items-center gap-1 hover:underline"
                >
                  <Trash2 size={12} /> Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-16">
        <h2 className="font-serif text-3xl mb-6">Bookings on your places</h2>
        {bookings.length === 0 ? (
          <p className="text-nestro-obsidian/70">No bookings yet.</p>
        ) : (
          <div className="border border-nestro-stone bg-white divide-y divide-nestro-stone">
            {bookings.map((b) => (
              <div key={b.id} className="grid grid-cols-1 md:grid-cols-5 gap-4 p-5 items-center" data-testid={`host-booking-${b.id}`}>
                <div className="md:col-span-2 font-serif text-lg">{b.listing_title}</div>
                <div className="text-sm">{b.guest_name}</div>
                <div className="text-sm text-nestro-obsidian/70">{b.check_in} → {b.check_out}</div>
                <div className="flex items-center justify-between gap-3">
                  <span className="label-eyebrow">{b.payment_status}</span>
                  <span className="font-serif text-lg">${b.total.toFixed(0)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
