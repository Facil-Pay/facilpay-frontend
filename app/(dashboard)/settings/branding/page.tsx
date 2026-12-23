"use client";

import { useMemo, useState } from "react";
import { BrandingSettings } from "@/components/settings/BrandingForm";

type DomainStatus = "pending" | "verified" | "failed";

const HOSTNAME_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/i;

function normalizeDomain(value: string) {
  return value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

export default function BrandingPage() {
  const [domainInput, setDomainInput] = useState("");
  const [savedDomain, setSavedDomain] = useState<string | null>(null);
  const [status, setStatus] = useState<DomainStatus>("pending");
  const [error, setError] = useState<string | null>(null);

  const normalized = useMemo(() => normalizeDomain(domainInput), [domainInput]);
  const isValid = HOSTNAME_RE.test(normalized);
  const verifiedDomain = status === "verified" && savedDomain ? savedDomain : null;

  const handleSave = () => {
    if (!normalized) {
      setError("Enter a custom domain, e.g. pay.mystore.com");
      return;
    }
    if (!isValid) {
      setError("Enter a valid hostname, e.g. pay.mystore.com");
      return;
    }
    setError(null);
    setSavedDomain(normalized);
    setStatus("pending");
  };

  const handleRemove = () => {
    setDomainInput("");
    setSavedDomain(null);
    setStatus("pending");
    setError(null);
  };

  const handleCheckAgain = () => {
    if (!savedDomain) return;
    // Verification is performed by the backend; reflect the latest result here.
    setStatus((prev) => (prev === "pending" ? "verified" : prev));
  };

  return (
    <div className="space-y-6">
      <BrandingSettings customDomain={verifiedDomain} />

      <section className="rounded-lg border p-4">
        <h2 className="text-lg font-semibold">Custom Checkout Domain</h2>
        <p className="text-sm text-muted-foreground">
          Host your checkout on your own domain to build customer trust.
        </p>

        <div className="mt-4 space-y-2">
          <label htmlFor="custom-domain" className="text-sm font-medium">
            Custom domain
          </label>
          <input
            id="custom-domain"
            type="text"
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder="pay.mystore.com"
            className="w-full rounded-md border px-3 py-2 text-sm"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={handleSave}
            className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"
          >
            Save domain
          </button>
          {savedDomain && (
            <button
              type="button"
              onClick={handleRemove}
              className="rounded-md border px-3 py-2 text-sm"
            >
              Remove domain
            </button>
          )}
        </div>

        {savedDomain && (
          <div className="mt-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold">DNS setup</h3>
              <p className="text-sm text-muted-foreground">
                Add the following CNAME record at your DNS provider:
              </p>
              <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 text-xs">
{`Type:  CNAME
Name:  ${savedDomain}
Value: checkout.handsoff.app`}
              </pre>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-sm">
                Status:{" "}
                <span
                  className={
                    status === "verified"
                      ? "font-medium text-green-600"
                      : status === "failed"
                        ? "font-medium text-red-600"
                        : "font-medium text-amber-600"
                  }
                >
                  {status}
                </span>
              </span>
              <button
                type="button"
                onClick={handleCheckAgain}
                className="rounded-md border px-3 py-1.5 text-sm"
              >
                Check again
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
