"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import ReceiptPreviewModal from "@/components/ReceiptPreviewModal";
import { useToast } from "@/components/ui/toast";
import { generateReceiptPdf } from "@/lib/pdfReceipt";
import { useBranding, useBusinessProfile, useSendTestReceipt, useUpdateBranding } from "@/lib/api/hooks/useSettings";
import { getMerchantUser } from "@/lib/storage";
import type { Branding } from "@/lib/types/settings";
import type { PaymentRecord } from "@/lib/types";
import { brandingSchema, type BrandingValues } from "@/lib/validation/settings";
import { CheckoutPreview } from "./CheckoutPreview";
import { Field, FormActions, SettingsError, SettingsLoading, SettingsSection, fieldInputClass } from "./form-fields";
import { LogoUploader } from "./LogoUploader";
import { useUnsavedChangesWarning } from "./use-unsaved-changes-warning";

const HOSTNAME_PATTERN = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/i;

type DomainStatus = "pending" | "verified" | "failed";

function normalizeDomain(value: string): string {
  return value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
}

function isValidDomain(value: string): boolean {
  return HOSTNAME_PATTERN.test(value);
}

export function BrandingSettings() {
  const { data, isLoading, isError, error, refetch } = useBranding();
  if (isLoading) return <SettingsLoading />;
  if (isError || !data) return <SettingsError message={error?.message ?? "Unknown error"} onRetry={() => void refetch()} />;
  return <BrandingForm branding={data} />;
}

function toFormValues(branding: Branding): BrandingValues {
  return {
    brandColor: branding.brandColor.toUpperCase(),
    logo: branding.logoUrl ?? null,
    logoFileName: undefined,
    receiptFooterText: branding.receiptFooterText ?? "",
    receiptSupportContact: branding.receiptSupportContact ?? "",
  };
}

/** A representative payment used only to render the receipt preview/test send — never persisted. */
function sampleReceiptPayment(businessName: string, supportEmail: string): PaymentRecord {
  return {
    id: "pay_preview_sample",
    date: new Date().toISOString(),
    amount: 25,
    asset: "USDC",
    status: "completed",
    customerEmail: "customer@example.com",
    customerWallet: "GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3IF5IS2RVSQF",
    merchantId: "merch_preview",
    merchantName: businessName || "Your business",
    merchantEmail: supportEmail || "support@example.com",
    txHash: "preview_tx_hash_sample",
    stellarExpertUrl: "https://stellar.expert/explorer/testnet/tx/preview_tx_hash_sample",
    fee: 0.00001,
    description: "Sample receipt for branding preview",
    memo: "PREVIEW",
  };
}

function BrandingForm({ branding }: { branding: Branding }) {
  const toast = useToast();
  const update = useUpdateBranding();
  const sendTestReceipt = useSendTestReceipt();
  const { data: profile } = useBusinessProfile();
  const [isReceiptPreviewOpen, setIsReceiptPreviewOpen] = useState(false);
  const [customDomain, setCustomDomain] = useState("");
  const [domainError, setDomainError] = useState<string | null>(null);
  const [domainStatus, setDomainStatus] = useState<DomainStatus | null>(null);
  const [isCheckingDomain, setIsCheckingDomain] = useState(false);
  const {
    control,
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<BrandingValues>({
    resolver: zodResolver(brandingSchema),
    defaultValues: toFormValues(branding),
  });

  useUnsavedChangesWarning(isDirty);

  const brandColor = watch("brandColor");
  const logo = watch("logo");
  const receiptFooterText = watch("receiptFooterText");
  const receiptSupportContact = watch("receiptSupportContact");

  const verifiedDomain = domainStatus === "verified" && customDomain ? customDomain : null;
  const checkoutBaseUrl = verifiedDomain ? `https://${verifiedDomain}` : "https://checkout.handsoff.app";
  const embedSnippet = `<script src="${checkoutBaseUrl}/embed.js" data-merchant="${profile?.businessName ?? "your-business"}"></script>`;

  function handleDomainChange(value: string) {
    setCustomDomain(value);
    setDomainStatus(null);
    if (!value.trim()) {
      setDomainError(null);
      return;
    }
    const normalized = normalizeDomain(value);
    setDomainError(isValidDomain(normalized) ? null : "Enter a valid hostname, e.g. pay.mystore.com");
  }

  async function handleCheckDomain() {
    const normalized = normalizeDomain(customDomain);
    if (!normalized) {
      setDomainError("Enter a custom domain first");
      setDomainStatus(null);
      return;
    }
    if (!isValidDomain(normalized)) {
      setDomainError("Enter a valid hostname, e.g. pay.mystore.com");
      setDomainStatus(null);
      return;
    }
    setDomainError(null);
    setCustomDomain(normalized);
    setIsCheckingDomain(true);
    try {
      // Verification is performed by the DNS check endpoint; until it responds
      // successfully the domain stays pending.
      const response = await fetch(`/api/checkout-domain/verify?domain=${encodeURIComponent(normalized)}`);
      if (!response.ok) throw new Error("Verification failed");
      const result = (await response.json()) as { verified?: boolean };
      setDomainStatus(result.verified ? "verified" : "pending");
    } catch {
      setDomainStatus("failed");
    } finally {
      setIsCheckingDomain(false);
    }
  }

  function handleRemoveDomain() {
    setCustomDomain("");
    setDomainError(null);
    setDomainStatus(null);
  }

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await update.mutateAsync(values);
      reset(toFormValues(saved));
      toast("Branding saved", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not save branding", "error");
    }
  });

  const currentUserEmail = getMerchantUser().email;

  async function handleSendTestReceipt() {
    try {
      // Generate from the current (possibly unsaved) form values first, so a
      // test send also proves the branding renders into a valid receipt.
      generateReceiptPdf(sampleReceiptPayment(profile?.businessName ?? "", receiptSupportContact || currentUserEmail), {
        accentColor: brandColor,
        footerText: receiptFooterText,
        supportContact: receiptSupportContact,
      });
      await sendTestReceipt.mutateAsync({ to: currentUserEmail });
      toast(`Test receipt sent to ${currentUserEmail}`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not send test receipt", "error");
    }
  }

  const previewPayment = sampleReceiptPayment(profile?.businessName ?? "", receiptSupportContact || currentUserEmail);

  return (
    <form onSubmit={onSubmit} noValidate>
      <SettingsSection title="Checkout branding" description="Your logo and colour are shown on hosted checkout pages and payment links.">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_320px]">
          <div className="space-y-6">
            <div>
              <p className="mb-1.5 text-sm font-medium text-zinc-800">Logo</p>
              <Controller
                control={control}
                name="logo"
                render={({ field }) => (
                  <LogoUploader
                    value={field.value}
                    onChange={(dataUrl, fileName) => {
                      field.onChange(dataUrl);
                      setValue("logoFileName", fileName);
                    }}
                  />
                )}
              />
            </div>

            <Field id="brandColor" label="Brand colour" error={errors.brandColor?.message}>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Pick brand colour"
                  value={/^#[0-9a-fA-F]{6}$/.test(brandColor) ? brandColor : "#20A7EE"}
                  onChange={(event) => setValue("brandColor", event.target.value.toUpperCase(), { shouldDirty: true, shouldValidate: true })}
                  className="h-10 w-12 cursor-pointer rounded-md border border-zinc-200 bg-white p-1"
                />
                <input
                  id="brandColor"
                  spellCheck={false}
                  className={`${fieldInputClass} max-w-[140px] font-mono uppercase`}
                  aria-invalid={errors.brandColor ? true : undefined}
                  aria-describedby={errors.brandColor ? "brandColor-error" : undefined}
                  {...register("brandColor")}
                />
              </div>
            </Field>
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-zinc-800">Live preview</p>
            <CheckoutPreview logo={logo} brandColor={brandColor} businessName={profile?.businessName ?? ""} />
          </div>
        </div>
        <div className="mt-6">
          <FormActions isDirty={isDirty} isSaving={update.isPending} onReset={() => reset()} />
        </div>
      </SettingsSection>

      <SettingsSection
        title="Custom checkout domain"
        description="Serve hosted checkout on your own domain to build customer trust."
      >
        <div className="space-y-4">
          <Field
            id="customDomain"
            label="Custom domain"
            error={domainError ?? undefined}
            hint="Enter a hostname such as pay.mystore.com. Leave empty to use the default Handsoff links."
          >
            <div className="flex flex-wrap items-center gap-3">
              <input
                id="customDomain"
                spellCheck={false}
                className={`${fieldInputClass} max-w-sm font-mono`}
                placeholder="pay.mystore.com"
                value={customDomain}
                aria-invalid={domainError ? true : undefined}
                onChange={(event) => handleDomainChange(event.target.value)}
              />
              <button
                type="button"
                onClick={() => void handleCheckDomain()}
                disabled={isCheckingDomain}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
              >
                {isCheckingDomain ? "Checking…" : "Check again"}
              </button>
              {customDomain && (
                <button
                  type="button"
                  onClick={handleRemoveDomain}
                  className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Remove domain
                </button>
              )}
            </div>
          </Field>

          {domainStatus && (
            <p
              className={
                domainStatus === "verified"
                  ? "text-sm font-medium text-emerald-600"
                  : domainStatus === "failed"
                    ? "text-sm font-medium text-red-600"
                    : "text-sm font-medium text-amber-600"
              }
            >
              {domainStatus === "verified"
                ? "Verified — your custom domain is live."
                : domainStatus === "failed"
                  ? "Verification failed. Check your DNS records and try again."
                  : "Pending — DNS changes can take up to 48 hours to propagate."}
            </p>
          )}

          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700">
            <p className="mb-2 font-medium text-zinc-800">DNS setup instructions</p>
            <p className="mb-2">Add the following CNAME record at your DNS provider:</p>
            <div className="overflow-x-auto rounded-md bg-white p-3 font-mono text-xs text-zinc-800">
              <div>Type: CNAME</div>
              <div>Name: {customDomain ? normalizeDomain(customDomain) : "pay"}</div>
              <div>Value: checkout.handsoff.app</div>
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 p-4 text-sm text-zinc-700">
            <p className="mb-2 font-medium text-zinc-800">Generated links, QR codes and embed snippets</p>
            <p className="mb-2 break-all font-mono text-xs text-zinc-800">{checkoutBaseUrl}/pay/your-link</p>
            <p className="mb-2 break-all font-mono text-xs text-zinc-800">{embedSnippet}</p>
            {!verifiedDomain && (
              <p className="text-xs text-zinc-500">Using default Handsoff links until your custom domain is verified.</p>
            )}
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Customer receipt emails"
        description="Shown on the receipts customers get after paying — logo and colour above are reused automatically."
      >
        <div className="grid grid-cols-1 gap-6">
          <Field id="receiptFooterText" label="Footer text" error={errors.receiptFooterText?.message} hint="Shown at the bottom of every receipt.">
            <textarea
              id="receiptFooterText"
              rows={2}
              className={fieldInputClass}
              placeholder="Thanks for your business!"
              {...register("receiptFooterText")}
            />
          </Field>

          <Field id="receiptSupportContact" label="Support contact" error={errors.receiptSupportContact?.message} hint="Email or phone customers can reach for receipt questions.">
            <input id="receiptSupportContact" className={fieldInputClass} placeholder="support@yourbusiness.com" {...register("receiptSupportContact")} />
          </Field>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setIsReceiptPreviewOpen(true)}
              className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Preview receipt
            </button>
            <button
              type="button"
              onClick={() => void handleSendTestReceipt()}
              disabled={sendTestReceipt.isPending}
              className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
            >
              {sendTestReceipt.isPending ? "Sending…" : "Send test receipt"}
            </button>
          </div>
        </div>
      </SettingsSection>

      <ReceiptPreviewModal
        open={isReceiptPreviewOpen}
        onClose={() => setIsReceiptPreviewOpen(false)}
        payment={previewPayment}
        accentColor={brandColor}
        footerText={receiptFooterText}
        supportContact={receiptSupportContact}
      />
    </form>
  );
}
