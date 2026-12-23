/**
 * tests/components/settings-forms-submit.test.tsx
 *
 * Renders the merchant settings forms end to end (issue #143): the query hooks
 * fetch from the shared MSW server in lib/mocks/server.ts, and each save is
 * captured at the network layer so the submitted payload is asserted exactly.
 * Validation messages are read from the Zod schemas in lib/validation/settings.ts
 * rather than copied into the tests.
 */

// lib/env.ts validates process.env when it is imported, and the MSW handlers import it.
// Fill any missing keys with the values from .env.example so the file runs without a local .env.
vi.hoisted(() => {
  const defaults: Record<string, string> = {
    NEXT_PUBLIC_API_BASE_URL: "http://localhost:4000/api/v1",
    NEXT_PUBLIC_AUTH_LOGOUT_URL: "http://localhost:3000/login",
    NEXT_PUBLIC_STELLAR_NETWORK: "testnet",
    NEXT_PUBLIC_STELLAR_HORIZON_URL: "https://horizon-testnet.stellar.org",
    NEXT_PUBLIC_SOROBAN_RPC_URL: "https://soroban-testnet.stellar.org",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    NEXT_PUBLIC_USE_MOCKS: "true",
  };
  for (const [key, value] of Object.entries(defaults)) process.env[key] ??= value;
});

import { HttpResponse, http } from "msw";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ZodType } from "zod";
import messages from "@/messages/en.json";
import { env } from "@/lib/env";
import { server } from "@/lib/mocks/server";
import { ToastProvider } from "@/components/ui/toast";
import { BusinessProfileSettings } from "@/components/settings/BusinessProfileForm";
import { BrandingSettings } from "@/components/settings/BrandingForm";
import { PaymentPreferencesSettings } from "@/components/settings/PaymentPreferencesForm";
import {
  brandingSchema,
  businessProfileSchema,
  paymentPreferencesSchema,
} from "@/lib/validation/settings";

const BASE = env.NEXT_PUBLIC_API_BASE_URL;

/** The first validation message Zod reports for `field`, so tests track the schema. */
function messageFor(schema: ZodType, input: unknown, field: string): string {
  const result = schema.safeParse(input);
  if (result.success) throw new Error(`Expected "${field}" to fail validation`);
  const issue = result.error.issues.find((item) => item.path[0] === field);
  if (!issue) throw new Error(`No validation issue reported for "${field}"`);
  return issue.message;
}

/** Records request bodies for a PATCH/POST route and answers with `respond(body)`. */
function recordRequests(
  method: "patch" | "post",
  path: string,
  respond: (body: Record<string, unknown>) => Record<string, unknown>,
) {
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http[method](`${BASE}${path}`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      bodies.push(body);
      return HttpResponse.json(respond(body));
    }),
  );
  return bodies;
}

function renderSettings(ui: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});

afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});

afterAll(() => {
  server.close();
});

// ─── Business profile ─────────────────────────────────────────────────────────

describe("BusinessProfileSettings", () => {
  it("loads the saved profile into the form fields", async () => {
    renderSettings(<BusinessProfileSettings />);

    expect(await screen.findByLabelText("Business name")).toHaveValue("Northstar Goods");
    expect(screen.getByLabelText("Legal name")).toHaveValue("Northstar Goods Ltd.");
    expect(screen.getByLabelText("Support email")).toHaveValue("support@northstar.example");
  });

  it("keeps Save disabled until a field changes", async () => {
    renderSettings(<BusinessProfileSettings />);
    await screen.findByLabelText("Business name");

    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("shows the schema message for a blank required field and sends nothing", async () => {
    const user = userEvent.setup();
    const patches = recordRequests("patch", "/merchant/profile", (body) => body);
    renderSettings(<BusinessProfileSettings />);

    await user.clear(await screen.findByLabelText("Business name"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const expected = messageFor(businessProfileSchema, { businessName: "" }, "businessName");
    expect(await screen.findByText(expected)).toHaveAttribute("id", "businessName-error");
    expect(screen.getByLabelText("Business name")).toHaveAttribute("aria-invalid", "true");
    expect(patches).toHaveLength(0);
  });

  it("shows the schema message for an invalid settlement address and sends nothing", async () => {
    const user = userEvent.setup();
    const patches = recordRequests("patch", "/merchant/profile", (body) => body);
    renderSettings(<BusinessProfileSettings />);

    await user.clear(await screen.findByLabelText("Settlement Stellar address"));
    await user.type(screen.getByLabelText("Settlement Stellar address"), "SABC");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const expected = messageFor(businessProfileSchema, { settlementAddress: "SABC" }, "settlementAddress");
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });

  it("submits the complete profile payload and confirms the save", async () => {
    const user = userEvent.setup();
    const patches = recordRequests("patch", "/merchant/profile", (body) => body);
    renderSettings(<BusinessProfileSettings />);

    const businessName = await screen.findByLabelText("Business name");
    await user.clear(businessName);
    await user.type(businessName, "Northstar Retail");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Business profile saved")).toBeInTheDocument();
    expect(patches).toEqual([
      {
        businessName: "Northstar Retail",
        legalName: "Northstar Goods Ltd.",
        website: "https://northstar.example",
        supportEmail: "support@northstar.example",
        country: "NG",
        category: "retail",
        settlementAddress: "GBT5PBINLNRI5RJPJBOPSMODBGIHALJQJ2ISTANRF54BGM2WVIBECCNB",
      },
    ]);
  });

  it("warns on navigation while dirty and stops warning after a successful save", async () => {
    const user = userEvent.setup();
    recordRequests("patch", "/merchant/profile", (body) => body);
    renderSettings(<BusinessProfileSettings />);

    const businessName = await screen.findByLabelText("Business name");
    const dirtyEvent = new Event("beforeunload", { cancelable: true });
    await user.type(businessName, " Store");
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("Business profile saved");

    const cleanEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanEvent);
    expect(cleanEvent.defaultPrevented).toBe(false);
  });
});

// ─── Branding ─────────────────────────────────────────────────────────────────

describe("BrandingSettings", () => {
  it("shows the saved brand colour in upper case", async () => {
    renderSettings(<BrandingSettings />);

    expect(await screen.findByLabelText("Brand colour")).toHaveValue("#20A7EE");
  });

  it("shows the schema message for an invalid colour and sends nothing", async () => {
    const user = userEvent.setup();
    const patches = recordRequests("patch", "/merchant/branding", (body) => body);
    renderSettings(<BrandingSettings />);

    const colour = await screen.findByLabelText("Brand colour");
    await user.clear(colour);
    await user.type(colour, "#20A7E");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const expected = messageFor(brandingSchema, { brandColor: "#20A7E", logo: null }, "brandColor");
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });

  it("submits the colour and receipt fields without uploading a logo", async () => {
    const user = userEvent.setup();
    const patches = recordRequests("patch", "/merchant/branding", (body) => body);
    const uploads = recordRequests("post", "/merchant/branding/logo", () => ({ logoUrl: "unused" }));
    renderSettings(<BrandingSettings />);

    await user.type(await screen.findByPlaceholderText("Thanks for your business!"), "Thanks!");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Branding saved")).toBeInTheDocument();
    expect(uploads).toHaveLength(0);
    expect(patches).toEqual([
      { brandColor: "#20A7EE", logoUrl: null, receiptFooterText: "Thanks!", receiptSupportContact: "" },
    ]);
  });

  it("rejects a non-image logo file without uploading it", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const uploads = recordRequests("post", "/merchant/branding/logo", () => ({ logoUrl: "unused" }));
    renderSettings(<BrandingSettings />);

    await screen.findByLabelText("Brand colour");
    await user.upload(screen.getByLabelText("Logo file"), new File(["plain text"], "notes.txt", { type: "text/plain" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Upload a PNG or SVG file.");
    expect(uploads).toHaveLength(0);
  });

  it("uploads a chosen SVG logo and saves its hosted URL", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const uploads = recordRequests("post", "/merchant/branding/logo", (body) => ({ logoUrl: body.dataUrl }));
    const patches = recordRequests("patch", "/merchant/branding", (body) => body);
    renderSettings(<BrandingSettings />);

    await screen.findByLabelText("Brand colour");
    await user.upload(
      screen.getByLabelText("Logo file"),
      new File(["<svg xmlns='http://www.w3.org/2000/svg'/>"], "logo.svg", { type: "image/svg+xml" }),
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Branding saved")).toBeInTheDocument();
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toMatchObject({ fileName: "logo.svg", contentType: "image/svg+xml" });
    expect(uploads[0].dataUrl).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(patches).toEqual([
      expect.objectContaining({ brandColor: "#20A7EE", logoUrl: uploads[0].dataUrl }),
    ]);
  });
});

// ─── Payment preferences ──────────────────────────────────────────────────────

describe("PaymentPreferencesSettings", () => {
  it("shows the saved accepted assets and expiry", async () => {
    renderSettings(<PaymentPreferencesSettings />);

    expect(await screen.findByRole("switch", { name: /XLM/ })).toBeChecked();
    expect(screen.getByRole("switch", { name: /USDC/ })).toBeChecked();
    expect(screen.getByRole("switch", { name: /EURC/ })).not.toBeChecked();
    expect(screen.getByLabelText("Default payment link expiry")).toHaveValue("24");
  });

  it("shows the schema message when no asset is accepted and sends nothing", async () => {
    const user = userEvent.setup();
    const patches = recordRequests("patch", "/merchant/preferences", (body) => body);
    renderSettings(<PaymentPreferencesSettings />);

    await user.click(await screen.findByRole("switch", { name: /XLM/ }));
    await user.click(screen.getByRole("switch", { name: /USDC/ }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const expected = messageFor(paymentPreferencesSchema, { acceptedAssets: [], memoPrefix: "" }, "acceptedAssets");
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });

  it("stops the memo prefix at 12 characters and rejects unsafe characters without sending", async () => {
    const user = userEvent.setup();
    const patches = recordRequests("patch", "/merchant/preferences", (body) => body);
    renderSettings(<PaymentPreferencesSettings />);

    const memo = await screen.findByLabelText("Statement descriptor / memo prefix");
    await user.clear(memo);
    await user.type(memo, "ABCDEFGHIJKLMN");
    expect(memo).toHaveValue("ABCDEFGHIJKL");

    await user.clear(memo);
    await user.type(memo, "ACME$");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const expected = messageFor(paymentPreferencesSchema, { acceptedAssets: ["XLM"], memoPrefix: "ACME$" }, "memoPrefix");
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });

  it("submits the changed assets, expiry and memo prefix", async () => {
    const user = userEvent.setup();
    const patches = recordRequests("patch", "/merchant/preferences", (body) => body);
    renderSettings(<PaymentPreferencesSettings />);

    await user.click(await screen.findByRole("switch", { name: /EURC/ }));
    await user.selectOptions(screen.getByLabelText("Default payment link expiry"), "168");
    const memo = screen.getByLabelText("Statement descriptor / memo prefix");
    await user.clear(memo);
    await user.type(memo, "NSG-2");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Payment preferences saved")).toBeInTheDocument();
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({
      acceptedAssets: ["XLM", "USDC", "EURC"],
      defaultLinkExpiryHours: 168,
      defaultRedirectUrl: "https://northstar.example/thanks",
      memoPrefix: "NSG-2",
    });
  });
});
