import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import api, { formatApiError, API } from "@/lib/api";
import { toast } from "sonner";
import { Upload, X } from "lucide-react";

const TYPES = ["beach", "cabin", "loft", "villa", "apartment", "cottage"];

const SUGGESTED_AMENITIES = [
  "Wi-Fi", "Kitchen", "Free parking", "Air conditioning", "Hot tub",
  "Pool", "Workspace", "Fireplace", "Washer", "Ocean view", "Mountain view",
];

const PRESET_IMAGES = [
  "https://images.unsplash.com/photo-1502672023488-70e25813eb80?w=1200&q=80",
  "https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=1200&q=80",
  "https://images.unsplash.com/photo-1518602164578-cd0074062767?w=1200&q=80",
  "https://images.unsplash.com/photo-1505691938895-1758d7feb511?w=1200&q=80",
  "https://images.unsplash.com/photo-1542718610-a1d656d1884c?w=1200&q=80",
  "https://images.unsplash.com/photo-1545569310-c55e6e0e1aae?w=1200&q=80",
];

export default function HostNewListingPage() {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [images, setImages] = useState([]);
  const [form, setForm] = useState({
    title: "",
    description: "",
    location: "",
    city: "",
    country: "",
    property_type: "loft",
    price_per_night: 200,
    bedrooms: 1,
    beds: 1,
    bathrooms: 1.0,
    max_guests: 2,
    amenities: [],
  });

  const set = (k) => (e) =>
    setForm((f) => ({ ...f, [k]: e.target?.value ?? e }));

  const toggleAmenity = (a) =>
    setForm((f) => ({
      ...f,
      amenities: f.amenities.includes(a)
        ? f.amenities.filter((x) => x !== a)
        : [...f.amenities, a],
    }));

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        const { data } = await api.post("/upload", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        const fullUrl = data.url.startsWith("http")
          ? data.url
          : `${process.env.REACT_APP_BACKEND_URL}${data.url}`;
        setImages((arr) => [...arr, fullUrl]);
      }
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const togglePreset = (url) =>
    setImages((arr) =>
      arr.includes(url) ? arr.filter((u) => u !== url) : [...arr, url]
    );

  const removeImage = (url) =>
    setImages((arr) => arr.filter((u) => u !== url));

  const submit = async (e) => {
    e.preventDefault();
    if (images.length === 0) {
      toast.error("Add at least one image");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...form,
        price_per_night: parseFloat(form.price_per_night),
        bedrooms: parseInt(form.bedrooms),
        beds: parseInt(form.beds),
        bathrooms: parseFloat(form.bathrooms),
        max_guests: parseInt(form.max_guests),
        images,
      };
      const { data } = await api.post("/listings", payload);
      toast.success("Listing published");
      nav(`/listings/${data.id}`);
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Could not publish");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="nestro-container py-12 max-w-4xl" data-testid="host-new-page">
      <div className="label-eyebrow text-nestro-deep mb-2">List a place</div>
      <h1 className="font-serif text-4xl md:text-5xl">Open your door.</h1>
      <p className="text-nestro-obsidian/70 mt-4 max-w-2xl">
        Share a place worth lingering. Add photos, the essentials, and a short story —
        guests will see this as your listing.
      </p>

      <form onSubmit={submit} className="mt-12 space-y-12" data-testid="host-new-form">
        <section>
          <h2 className="font-serif text-2xl mb-6">The essentials</h2>
          <div className="grid sm:grid-cols-2 gap-6">
            <label className="block sm:col-span-2">
              <div className="label-eyebrow text-nestro-deep mb-1">Title</div>
              <input className="input-line" required value={form.title} onChange={set("title")} data-testid="new-title" />
            </label>
            <label className="block sm:col-span-2">
              <div className="label-eyebrow text-nestro-deep mb-1">Description</div>
              <textarea rows={4} className="input-box" required value={form.description} onChange={set("description")} data-testid="new-description" />
            </label>
            <label className="block">
              <div className="label-eyebrow text-nestro-deep mb-1">City</div>
              <input className="input-line" required value={form.city} onChange={set("city")} data-testid="new-city" />
            </label>
            <label className="block">
              <div className="label-eyebrow text-nestro-deep mb-1">Country</div>
              <input className="input-line" required value={form.country} onChange={set("country")} data-testid="new-country" />
            </label>
            <label className="block sm:col-span-2">
              <div className="label-eyebrow text-nestro-deep mb-1">Neighborhood / Location</div>
              <input className="input-line" required value={form.location} onChange={set("location")} data-testid="new-location" />
            </label>
            <label className="block">
              <div className="label-eyebrow text-nestro-deep mb-1">Property type</div>
              <select className="input-box" value={form.property_type} onChange={set("property_type")} data-testid="new-type">
                {TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <div className="label-eyebrow text-nestro-deep mb-1">Price / night (USD)</div>
              <input className="input-line" type="number" min={10} required value={form.price_per_night} onChange={set("price_per_night")} data-testid="new-price" />
            </label>
            <label className="block">
              <div className="label-eyebrow text-nestro-deep mb-1">Bedrooms</div>
              <input className="input-line" type="number" min={0} value={form.bedrooms} onChange={set("bedrooms")} data-testid="new-bedrooms" />
            </label>
            <label className="block">
              <div className="label-eyebrow text-nestro-deep mb-1">Beds</div>
              <input className="input-line" type="number" min={1} value={form.beds} onChange={set("beds")} data-testid="new-beds" />
            </label>
            <label className="block">
              <div className="label-eyebrow text-nestro-deep mb-1">Bathrooms</div>
              <input className="input-line" type="number" min={0} step="0.5" value={form.bathrooms} onChange={set("bathrooms")} data-testid="new-baths" />
            </label>
            <label className="block">
              <div className="label-eyebrow text-nestro-deep mb-1">Max guests</div>
              <input className="input-line" type="number" min={1} value={form.max_guests} onChange={set("max_guests")} data-testid="new-max-guests" />
            </label>
          </div>
        </section>

        <section>
          <h2 className="font-serif text-2xl mb-6">Amenities</h2>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_AMENITIES.map((a) => {
              const on = form.amenities.includes(a);
              return (
                <button
                  type="button"
                  key={a}
                  onClick={() => toggleAmenity(a)}
                  data-testid={`amenity-${a}`}
                  className={`label-eyebrow px-4 py-2 border ${
                    on ? "bg-nestro-deep text-white border-nestro-deep" : "border-nestro-stone hover:border-nestro-deep"
                  }`}
                >
                  {a}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h2 className="font-serif text-2xl mb-2">Photos</h2>
          <p className="text-sm text-nestro-obsidian/70 mb-5">Upload your own or pick from our curated set.</p>

          <label className="border-2 border-dashed border-nestro-stone p-8 flex flex-col items-center justify-center text-center cursor-pointer hover:border-nestro-deep transition-colors block">
            <Upload size={22} strokeWidth={1.5} />
            <div className="mt-3 label-eyebrow">{uploading ? "Uploading…" : "Click to upload"}</div>
            <div className="text-xs text-nestro-obsidian/60 mt-1">PNG, JPG or WEBP · up to 8MB</div>
            <input
              type="file"
              multiple
              accept="image/*"
              onChange={handleUpload}
              className="hidden"
              data-testid="new-upload-input"
            />
          </label>

          <div className="mt-6">
            <div className="label-eyebrow text-nestro-obsidian/60 mb-3">Or use a curated photo</div>
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {PRESET_IMAGES.map((url) => {
                const on = images.includes(url);
                return (
                  <button
                    type="button"
                    key={url}
                    onClick={() => togglePreset(url)}
                    data-testid={`preset-${url.slice(-12)}`}
                    className={`aspect-square overflow-hidden border-2 ${on ? "border-nestro-deep" : "border-transparent"}`}
                  >
                    <img src={url} alt="" className="w-full h-full object-cover" />
                  </button>
                );
              })}
            </div>
          </div>

          {images.length > 0 && (
            <div className="mt-6">
              <div className="label-eyebrow text-nestro-obsidian/60 mb-3">Selected ({images.length})</div>
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                {images.map((url) => (
                  <div key={url} className="relative aspect-square overflow-hidden group">
                    <img src={url} alt="" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeImage(url)}
                      className="absolute top-1 right-1 bg-nestro-obsidian/80 text-white p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-label="Remove image"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <button type="submit" disabled={busy} className="btn-primary" data-testid="new-submit-btn">
          {busy ? "Publishing…" : "Publish listing"}
        </button>
      </form>
    </div>
  );
}
