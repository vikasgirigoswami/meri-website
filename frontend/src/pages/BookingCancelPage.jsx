import React from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle } from "lucide-react";

export default function BookingCancelPage() {
  const { id } = useParams();
  return (
    <div className="nestro-container py-24 max-w-2xl text-center" data-testid="booking-cancel-page">
      <AlertCircle size={64} className="text-nestro-terracotta mx-auto" strokeWidth={1.2} />
      <h1 className="font-serif text-4xl mt-6">Checkout canceled.</h1>
      <p className="text-nestro-obsidian/70 mt-3">
        No charge was made. Your dates aren't held — book again when you're ready.
      </p>
      <div className="mt-10 flex gap-3 justify-center">
        <Link to="/trips" className="btn-secondary" data-testid="cancel-trips-btn">My trips</Link>
        <Link to="/listings" className="btn-primary" data-testid="cancel-explore-btn">Back to stays</Link>
      </div>
    </div>
  );
}
