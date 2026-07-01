import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import api from "@/lib/api";
import { CheckCircle2, Clock, AlertCircle } from "lucide-react";

const MAX_POLLS = 8;
const INTERVAL_MS = 2000;

export default function BookingConfirmPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const sessionId = params.get("session_id");
  const [status, setStatus] = useState("checking"); // checking | paid | pending | expired | error
  const [booking, setBooking] = useState(null);
  const attemptsRef = useRef(0);

  const fetchBooking = useCallback(async () => {
    try {
      const { data } = await api.get(`/bookings/${id}`);
      setBooking(data);
      if (data.payment_status === "paid") setStatus("paid");
    } catch {
      /* ignore */
    }
  }, [id]);

  const poll = useCallback(async () => {
    if (!sessionId) {
      await fetchBooking();
      setStatus("error");
      return;
    }
    try {
      const { data } = await api.get(`/checkout/status/${sessionId}`);
      if (data.payment_status === "paid") {
        setStatus("paid");
        await fetchBooking();
        return;
      }
      if (data.status === "expired") {
        setStatus("expired");
        return;
      }
      if (attemptsRef.current >= MAX_POLLS) {
        setStatus("pending");
        return;
      }
      attemptsRef.current += 1;
      setTimeout(poll, INTERVAL_MS);
    } catch {
      setStatus("error");
    }
  }, [sessionId, fetchBooking]);

  useEffect(() => {
    fetchBooking();
    poll();
    // eslint-disable-next-line
  }, []);

  const renderStatus = () => {
    if (status === "paid") {
      return (
        <>
          <CheckCircle2 size={64} className="text-nestro-deep mx-auto" strokeWidth={1.2} />
          <h1 className="font-serif text-4xl md:text-5xl mt-6">Your nest is secured.</h1>
          <p className="text-nestro-obsidian/70 mt-3">Payment confirmed. Pack lightly.</p>
        </>
      );
    }
    if (status === "expired") {
      return (
        <>
          <AlertCircle size={64} className="text-nestro-terracotta mx-auto" strokeWidth={1.2} />
          <h1 className="font-serif text-4xl mt-6">Checkout expired.</h1>
          <p className="text-nestro-obsidian/70 mt-3">No charge was made. Please try again.</p>
        </>
      );
    }
    if (status === "pending") {
      return (
        <>
          <Clock size={64} className="text-nestro-obsidian mx-auto" strokeWidth={1.2} />
          <h1 className="font-serif text-4xl mt-6">Almost there…</h1>
          <p className="text-nestro-obsidian/70 mt-3">
            Your payment is still processing. Refresh in a moment.
          </p>
        </>
      );
    }
    if (status === "error") {
      return (
        <>
          <AlertCircle size={64} className="text-red-600 mx-auto" strokeWidth={1.2} />
          <h1 className="font-serif text-4xl mt-6">Something went sideways.</h1>
          <p className="text-nestro-obsidian/70 mt-3">We couldn't verify your payment. Contact support.</p>
        </>
      );
    }
    return (
      <>
        <Clock size={64} className="text-nestro-deep mx-auto animate-pulse" strokeWidth={1.2} />
        <h1 className="font-serif text-4xl mt-6">Confirming your stay…</h1>
        <p className="text-nestro-obsidian/70 mt-3">Talking to Stripe. One moment.</p>
      </>
    );
  };

  return (
    <div className="nestro-container py-24 max-w-3xl text-center" data-testid="booking-confirm-page">
      {renderStatus()}

      {booking && (
        <div className="mt-12 border border-nestro-stone bg-white p-8 text-left" data-testid="booking-summary">
          <div className="label-eyebrow text-nestro-deep mb-2">Booking</div>
          <h2 className="font-serif text-2xl">{booking.listing_title}</h2>
          <div className="grid sm:grid-cols-3 gap-6 mt-6 text-sm">
            <div>
              <div className="label-eyebrow text-nestro-obsidian/60">Check in</div>
              <div className="mt-1">{booking.check_in}</div>
            </div>
            <div>
              <div className="label-eyebrow text-nestro-obsidian/60">Check out</div>
              <div className="mt-1">{booking.check_out}</div>
            </div>
            <div>
              <div className="label-eyebrow text-nestro-obsidian/60">Total</div>
              <div className="mt-1 font-serif text-xl">${booking.total.toFixed(2)}</div>
            </div>
          </div>
        </div>
      )}

      <div className="mt-10 flex flex-wrap gap-3 justify-center">
        <Link to="/trips" className="btn-primary" data-testid="confirm-trips-btn">View my trips</Link>
        <Link to="/listings" className="btn-secondary" data-testid="confirm-explore-btn">Keep exploring</Link>
      </div>
    </div>
  );
}
