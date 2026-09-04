"use client";

// Ported from shared/data.js's contactFieldHTML/wireContactField/
// readContactField: an email-or-phone toggle used by every registration
// wizard. Controlled component — the parent owns the value.

export type ContactValue = { method: "email" | "phone"; email: string; phone: string };

export const EMPTY_CONTACT: ContactValue = { method: "email", email: "", phone: "" };

/** What the API actually wants: whichever half is selected, as {email} or {phone}. */
export function contactPayload(v: ContactValue): { email: string } | { phone: string } {
  return v.method === "phone" ? { phone: v.phone.trim() } : { email: v.email.trim() };
}

export function contactFilled(v: ContactValue): boolean {
  return v.method === "phone" ? !!v.phone.trim() : !!v.email.trim();
}

export function ContactField({ value, onChange }: { value: ContactValue; onChange: (v: ContactValue) => void }) {
  return (
    <>
      <div className="seg" style={{ marginBottom: "var(--s3)" }}>
        <label>
          <input
            type="radio"
            checked={value.method === "email"}
            onChange={() => onChange({ ...value, method: "email" })}
          />
          <span>Email</span>
        </label>
        <label>
          <input
            type="radio"
            checked={value.method === "phone"}
            onChange={() => onChange({ ...value, method: "phone" })}
          />
          <span>Phone</span>
        </label>
      </div>
      {value.method === "email" ? (
        <label className="field">
          <span className="lab">
            Email<span className="req">*</span>
          </span>
          <input
            value={value.email}
            onChange={(e) => onChange({ ...value, email: e.target.value })}
            placeholder="you@example.com"
          />
        </label>
      ) : (
        <label className="field">
          <span className="lab">
            Phone<span className="req">*</span>
          </span>
          <input
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
            placeholder="+919876543210"
          />
          <span className="hint">Include the country code, e.g. +91 for India.</span>
          {/* Phone verification isn't automatic yet (no DLT-registered SMS
              route for India) — an admin has to vouch for the account by
              hand. Email verifies itself immediately, so it's the better
              default; this only shows once someone has actively chosen
              phone, not as a blanket warning up front. */}
          <span className="hint">
            Email is recommended — it verifies itself right away. A phone number needs an admin to verify it by hand,
            so there may be a short wait before you can book.
          </span>
        </label>
      )}
    </>
  );
}
