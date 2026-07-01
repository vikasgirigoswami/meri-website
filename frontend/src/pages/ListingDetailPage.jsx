import React, { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Star, MapPin, Users, Bed, Bath, Check, ArrowRight } from "lucide-react";
import { toast } from "sonner";

function Amenity({ name }) {
  return (
    <div className="flex items-center gap-3 py-3 border-b border-nestro-stone last:border-0">
      <Check size={14} strokeWidth={1.5} className="text-nestro-deep" />
      <span className="text-sm">{name}</span>
    </div>
  );
}

function Gallery({ images = [] }) {
  const imgs = images.slice(0, 5);
  while (imgs.length < 5) imgs.push(imgs[0] || "");
  return (
    <div className="grid grid-cols-1 md:grid-cols-4 md:grid-rows-2 gap-2 h-[55vh] min-h-[420px]">
      <div className="md:col-span-2 md:row-span-2 overflow-hidden">
        <img src={imgs[0]} alt="" className="w-full h-full object-cover" />
      </div>
      {imgs.slice(1, 5).map((src, i) => (
        <div key={i} className="overflow-hidden hidden md:block">
          <img src={src} alt="" className="w-full h-full object-cover" />
        </div>
      ))}
    </div>
  );
}

function BookingWidget({ listing }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState(1);
  const [busy, setBusy] = useState(false);

  const nights = useMemo(() => {
    if (!checkIn || !checkOut) return 0;
    const d = (new Date(checkOut) - new Date(checkIn)) / 86400000;
    return d > 0 ? d : 0;
  }, [checkIn, checkOut]);

  const subtotal = nights * (listing.price_per_night || 0);
  const fee = +(subtotal * 0.12).toFixed(2);
  const total = +(subtotal + fee).toFixed(2);

  const handleBook = async () => {
    if (!user) {
      nav(`/login?next=/listings/${listing.id}`);
      return;
    }
    if (!checkIn || !checkOut || nights <= 0) {
      toast.error("Please pick valid dates");
      return;
    }
    setBusy(true);
    try {
      const { data: booking } = await api.post("/bookings", {
        listing_id: listing.id,
        check_in: checkIn,
        check_out: checkOut,
        guests,
      });
      const origin_url = window.location.origin;
      const { data: session } = await api.post("/checkout/session", {
        booking_id: booking.id,
        origin_url,
      });
      window.location.href = session.url;
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-nestro-stone bg-white p-6 sticky top-28" data-testid="booking-widget">
      <div className="flex items-baseline gap-2 mb-4">
        <span className="font-serif text-3xl">${listing.price_per_night}</span>
        <span className="text-sm text-nestro-obsidian/60">/ night</span>
      </div>

      <div className="grid grid-cols-2 border border-nestro-stone divide-x divide-nestro-stone">
        <label className="p-3">
          <div className="label-eyebrow text-nestro-deep">Check in</div>
          <input
            type="date"
            data-testid="book-checkin"
            value={checkIn}
            onChange={(e) => setCheckIn(e.target.value)}
            className="w-full mt-1 outline-none text-sm bg-transparent"
          />
        </label>
        <label className="p-3">
          <div className="label-eyebrow text-nestro-deep">Check out</div>
          <input
            type="date"
            data-testid="book-checkout"
            value={checkOut}
            onChange={(e) => setCheckOut(e.target.value)}
            className="w-full mt-1 outline-none text-sm bg-transparent"
          />
        </label>
      </div>
      <label className="block p-3 border border-t-0 border-nestro-stone">
        <div className="label-eyebrow text-nestro-deep">Guests</div>
        <input
          type="number"
          min={1}
          max={listing.max_guests || 10}
          value={guests}
          data-testid="book-guests"
          onChange={(e) => setGuests(parseInt(e.target.value || "1"))}
          className="w-full mt-1 outline-none text-sm bg-transparent"
        />
      </label>

      <button
        onClick={handleBook}
        disabled={busy || nights <= 0}
        data-testid="book-property-btn"
        className="btn-primary w-full mt-5"
      >
        {busy ? "Preparing checkout…" : nights > 0 ? `Reserve · ${nights} night${nights > 1 ? "s" : ""}` : "Choose dates to reserve"}
        {!busy && nights > 0 && <ArrowRight size={14} />}
      </button>

      {nights > 0 && (
        <div className="mt-5 text-sm space-y-2">
          <div className="flex justify-between">
            <span>${listing.price_per_night} × {nights} nights</span>
            <span>${subtotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-nestro-obsidian/70">
            <span>Service fee (12%)</span>
            <span>${fee.toFixed(2)}</span>
          </div>
          <div className="divider-rule my-2" />
          <div className="flex justify-between font-medium">
            <span>Total</span>
            <span data-testid="book-total">${total.toFixed(2)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function ReviewsSection({ listingId }) {
  const { user } = useAuth();
  const [reviews, setReviews] = useState([]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    const { data } = await api.get(`/listings/${listingId}/reviews`);
    setReviews(data);
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [listingId]);

  const submit = async (e) => {
    e.preventDefault();
    if (!user) {
      toast.error("Please sign in to leave a review");
      return;
    }
    if (!comment.trim()) return;
    setSubmitting(true);
    try {
      await api.post(`/listings/${listingId}/reviews`, { rating, comment });
      setComment("");
      setRating(5);
      await load();
      toast.success("Review posted");
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-16 border-t border-nestro-stone pt-12" data-testid="reviews-section">
      <div className="label-eyebrow text-nestro-deep mb-2">Voices</div>
      <h2 className="font-serif text-3xl mb-8">What guests said</h2>

      {reviews.length === 0 ? (
        <p className="text-nestro-obsidian/60">No reviews yet — be the first.</p>
      ) : (
        <div className="grid md:grid-cols-2 gap-x-12 gap-y-8">
          {reviews.map((r) => (
            <div key={r.id} data-testid={`review-${r.id}`} className="">
              <div className="flex items-center gap-2 text-sm">
                <Star size={14} className="fill-nestro-terracotta text-nestro-terracotta" />
                <span className="font-medium">{r.rating.toFixed(1)}</span>
                <span className="text-nestro-obsidian/60">· {r.user_name}</span>
              </div>
              <p className="mt-2 text-nestro-obsidian/85 leading-relaxed">{r.comment}</p>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="mt-12 max-w-2xl" data-testid="review-form">
        <h3 className="font-serif text-2xl mb-4">Leave a review</h3>
        <div className="flex items-center gap-3 mb-3">
          <span className="label-eyebrow">Rating</span>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              type="button"
              key={n}
              onClick={() => setRating(n)}
              data-testid={`star-${n}`}
              aria-label={`Rate ${n}`}
            >
              <Star
                size={20}
                className={n <= rating ? "fill-nestro-terracotta text-nestro-terracotta" : "text-nestro-stone"}
              />
            </button>
          ))}
        </div>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={4}
          placeholder="Share what stood out…"
          data-testid="review-comment"
          className="input-box w-full"
        />
        <button type="submit" disabled={submitting} className="btn-primary mt-3" data-testid="review-submit-btn">
          {submitting ? "Posting…" : "Post review"}
        </button>
      </form>
    </div>
  );
}

export default function ListingDetailPage() {
  const { id } = useParams();
  const [listing, setListing] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get(`/listings/${id}`)
      .then(({ data }) => setListing(data))
      .catch((e) => setErr(formatApiError(e.response?.data?.detail) || "Not found"));
  }, [id]);

  if (err) {
    return (
      <div className="nestro-container py-24 text-center" data-testid="listing-error">
        <h2 className="font-serif text-3xl">Stay not found.</h2>
        <Link to="/listings" className="btn-secondary mt-6 inline-flex">Back to explore</Link>
      </div>
    );
  }
  if (!listing) {
    return <div className="nestro-container py-24" data-testid="listing-loading">Loading…</div>;
  }

  return (
    <div className="nestro-container py-12" data-testid="listing-detail">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="label-eyebrow text-nestro-deep mb-2">{listing.property_type}</div>
          <h1 className="font-serif text-4xl md:text-5xl text-nestro-obsidian" data-testid="listing-title">
            {listing.title}
          </h1>
          <div className="flex items-center gap-4 mt-3 text-sm">
            <div className="flex items-center gap-1">
              <Star size={14} className="fill-nestro-terracotta text-nestro-terracotta" />
              <span className="font-medium">{(listing.rating_avg || 0).toFixed(2)}</span>
              <span className="text-nestro-obsidian/60">({listing.rating_count || 0})</span>
            </div>
            <div className="flex items-center gap-1 text-nestro-obsidian/70">
              <MapPin size={14} /> {listing.location}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8">
        <Gallery images={listing.images} />
      </div>

      <div className="grid lg:grid-cols-3 gap-16 mt-12">
        <div className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-6 text-sm text-nestro-obsidian/80 border-b border-nestro-stone pb-6">
            <div className="flex items-center gap-2"><Users size={14} /> {listing.max_guests} guests</div>
            <div className="flex items-center gap-2"><Bed size={14} /> {listing.bedrooms} bedrooms · {listing.beds} beds</div>
            <div className="flex items-center gap-2"><Bath size={14} /> {listing.bathrooms} baths</div>
          </div>

          {listing.host && (
            <div className="mt-6 flex items-center gap-4">
              <div className="w-12 h-12 bg-nestro-deep text-white flex items-center justify-center font-serif text-xl">
                {listing.host.name?.[0] || "H"}
              </div>
              <div>
                <div className="label-eyebrow text-nestro-deep">Hosted by</div>
                <div className="font-medium">{listing.host.name}</div>
              </div>
            </div>
          )}

          <p className="mt-8 text-nestro-obsidian/85 text-lg leading-relaxed" data-testid="listing-description">
            {listing.description}
          </p>

          <div className="mt-10">
            <div className="label-eyebrow text-nestro-deep mb-2">What's inside</div>
            <h3 className="font-serif text-2xl mb-2">Amenities</h3>
            <div className="grid sm:grid-cols-2 gap-x-10 mt-4">
              {(listing.amenities || []).map((a) => (
                <Amenity key={a} name={a} />
              ))}
            </div>
          </div>

          <ReviewsSection listingId={listing.id} />
        </div>

        <div className="lg:col-span-1">
          <BookingWidget listing={listing} />
        </div>
      </div>
    </div>
  );
}
