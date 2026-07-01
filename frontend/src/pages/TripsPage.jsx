import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "@/lib/api";

function statusBadge(s) {
  const map = {
    confirmed: "bg-nestro-deep text-white",
    pending_payment: "bg-nestro-terracotta text-white",
    expired: "bg-nestro-stone text-nestro-obsidian",
  };
  return map[s] || "bg-nestro-stone text-nestro-obsidian";
}

export default function TripsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/bookings/me")
      .then(({ data }) => setBookings(data))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="nestro-container py-12" data-testid="trips-page">
      <div className="label-eyebrow text-nestro-deep mb-2">Itinerary</div>
      <h1 className="font-serif text-4xl md:text-5xl">My trips</h1>

      {loading ? (
        <div className="mt-12 text-nestro-obsidian/60">Loading…</div>
      ) : bookings.length === 0 ? (
        <div className="mt-12">
          <p className="text-nestro-obsidian/70">No bookings yet. Time to wander.</p>
          <Link to="/listings" className="btn-primary mt-6 inline-flex" data-testid="trips-explore-btn">
            Explore stays
          </Link>
        </div>
      ) : (
        <div className="mt-10 grid gap-6">
          {bookings.map((b) => (
            <Link
              to={`/listings/${b.listing_id}`}
              key={b.id}
              data-testid={`trip-${b.id}`}
              className="grid grid-cols-1 md:grid-cols-[260px,1fr,auto] gap-6 items-center border border-nestro-stone bg-white hover:border-nestro-deep transition-colors"
            >
              <div className="aspect-[4/3] md:aspect-auto md:h-full overflow-hidden">
                {b.listing_image && <img src={b.listing_image} alt="" className="w-full h-full object-cover" />}
              </div>
              <div className="p-6">
                <div className="label-eyebrow text-nestro-deep">{b.nights} nights · {b.guests} guests</div>
                <h3 className="font-serif text-2xl mt-2">{b.listing_title}</h3>
                <div className="text-sm text-nestro-obsidian/70 mt-2">
                  {b.check_in} → {b.check_out}
                </div>
              </div>
              <div className="p-6 flex flex-col items-start md:items-end gap-3">
                <span className={`label-eyebrow px-3 py-1 ${statusBadge(b.status)}`}>{b.status.replace("_", " ")}</span>
                <span className="font-serif text-2xl">${b.total.toFixed(2)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
