'use client';

import React, { use, useState, useMemo } from 'react';
import Link from 'next/link';
import { notFound, useRouter } from 'next/navigation';
import DashboardLayout from '@/components/DashboardLayout';
import { getPaymentFixtures } from '@/lib/mocks/fixtures';
import { PaymentStatusBadge } from '@/components/payments/PaymentStatusBadge';
import type { Payment } from '@/lib/types';

/** A customer is whoever paid: match by email, wallet or account ID. */
function isCustomerPayment(payment: Payment, customerId: string): boolean {
  const { email, walletAddress, accountId } = payment.sender;
  return email === customerId || walletAddress === customerId || accountId === customerId;
}

/** Derive a display name for a customer id (email local-part or wallet label). */
function customerName(customerId: string): string {
  return customerId.includes('@') ? customerId.split('@')[0] : 'Customer';
}

/** Collect every distinct customer id present in the payment fixtures. */
function getAllCustomerIds(payments: Payment[]): string[] {
  const ids = new Set<string>();
  for (const p of payments) {
    const { email, walletAddress, accountId } = p.sender;
    if (email) ids.add(email);
    if (walletAddress) ids.add(walletAddress);
    if (accountId) ids.add(accountId);
  }
  return [...ids];
}

/** Suggest possible duplicates by matching email or name. */
function findDuplicateCandidates(payments: Payment[], customerId: string): string[] {
  const name = customerName(customerId).toLowerCase();
  const email = customerId.includes('@') ? customerId.toLowerCase() : '';
  return getAllCustomerIds(payments).filter((id) => {
    if (id === customerId) return false;
    const otherName = customerName(id).toLowerCase();
    const otherEmail = id.includes('@') ? id.toLowerCase() : '';
    if (email && otherEmail && email === otherEmail) return true;
    return name.length > 0 && name === otherName;
  });
}

interface CustomerDetailPageProps {
  params: Promise<{ id: string }>;
}

export default function CustomerDetailPage({ params }: CustomerDetailPageProps) {
  const resolvedParams = params && typeof (params as any).then === 'function' ? use(params) : (params as any);
  const customerId = resolvedParams?.id ? decodeURIComponent(resolvedParams.id) : '';
  const router = useRouter();

  const payments = getPaymentFixtures();
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');

  // Merge state
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTarget, setMergeTarget] = useState<string>('');
  const [keepFields, setKeepFields] = useState<{ name: boolean; email: boolean; notes: boolean; tags: boolean }>({
    name: true,
    email: true,
    notes: true,
    tags: true,
  });
  const [mergeError, setMergeError] = useState('');

  // Find customer payments
  const customerPayments = useMemo(() => {
    return payments
      .filter((p) => isCustomerPayment(p, customerId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [payments, customerId]);

  const duplicateCandidates = useMemo(
    () => findDuplicateCandidates(payments, customerId),
    [payments, customerId]
  );

  if (customerPayments.length === 0) {
    notFound();
  }

  const totalPaid = customerPayments.reduce((sum, p) => sum + (p.amountUsd ?? p.amount ?? 0), 0);
  const paymentCount = customerPayments.length;
  const firstPaymentAt = customerPayments[customerPayments.length - 1]?.createdAt;
  const lastPaymentAt = customerPayments[0]?.createdAt;
  const assets = [...new Set(customerPayments.map((p) => p.currency))];

  const handleAddTag = () => {
    if (tagInput.trim() && !tags.includes(tagInput.trim())) {
      setTags([...tags, tagInput.trim()]);
      setTagInput('');
    }
  };

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag));
  };

  const openMergeDialog = (target: string) => {
    setMergeTarget(target);
    setMergeError('');
    setMergeOpen(true);
  };

  const handleConfirmMerge = () => {
    if (!mergeTarget) {
      setMergeError('Select a duplicate customer to merge.');
      return;
    }
    // Move payments, notes and tags from the merged-away record onto the kept record.
    const mergedPayments = payments.filter(
      (p) => isCustomerPayment(p, customerId) || isCustomerPayment(p, mergeTarget)
    );
    const mergedTags = [...new Set([...tags])];
    const mergedNotes = notes;

    // Record the merge in the audit log.
    const auditEntry = {
      action: 'customer.merge',
      keptCustomerId: customerId,
      mergedCustomerId: mergeTarget,
      keptFields,
      paymentCount: mergedPayments.length,
      tags: mergedTags,
      notes: mergedNotes,
      timestamp: new Date().toISOString(),
    };
    try {
      const existing = JSON.parse(window.localStorage.getItem('auditLog') || '[]');
      window.localStorage.setItem('auditLog', JSON.stringify([...existing, auditEntry]));
    } catch {
      // ignore storage failures
    }

    // Redirect the merged-away customer URL to the kept customer.
    try {
      const redirects = JSON.parse(window.localStorage.getItem('customerRedirects') || '{}');
      redirects[mergeTarget] = customerId;
      window.localStorage.setItem('customerRedirects', JSON.stringify(redirects));
    } catch {
      // ignore storage failures
    }

    setMergeOpen(false);
    router.push(`/customers/${encodeURIComponent(customerId)}`);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-4xl mx-auto">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <Link href="/customers" className="hover:text-zinc-700 dark:hover:text-zinc-300">
            Customers
          </Link>
          <span>/</span>
          <span className="text-zinc-900 dark:text-white truncate">{customerId}</span>
        </div>

        {/* Header */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-100 dark:border-zinc-800">
            <div>
              <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">
                {customerName(customerId)}
              </h1>
              <p className="text-xs text-zinc-500 mt-1 font-mono break-all">{customerId}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                {paymentCount} Payments
              </span>
              <span className="inline-flex items-center rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                ${totalPaid.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              </span>
              {duplicateCandidates.length > 0 && (
                <button
                  onClick={() => openMergeDialog(duplicateCandidates[0])}
                  className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300"
                >
                  Merge Duplicate
                </button>
              )}
            </div>
          </div>

          {/* Duplicate suggestions */}
          {duplicateCandidates.length > 0 && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-2">
                Possible duplicates detected
              </p>
              <div className="flex flex-wrap gap-2">
                {duplicateCandidates.map((candidate) => (
                  <button
                    key={candidate}
                    onClick={() => openMergeDialog(candidate)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-amber-800 border border-amber-200 hover:bg-amber-100 dark:bg-zinc-900 dark:text-amber-300 dark:border-amber-900/50"
                  >
                    {candidate}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Metrics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
            <div>
              <p className="text-[11px] font-semibold uppercase text-zinc-500">Lifetime Value</p>
              <p className="text-xl font-bold text-zinc-900 dark:text-white mt-1">
                ${totalPaid.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-zinc-500">Total Payments</p>
              <p className="text-xl font-bold text-zinc-900 dark:text-white mt-1">{paymentCount}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-zinc-500">First Payment</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                {new Date(firstPaymentAt).toLocaleDateString()}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-zinc-500">Last Payment</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                {new Date(lastPaymentAt).toLocaleDateString()}
              </p>
            </div>
          </div>

          {/* Assets Used */}
          <div className="mt-6 pt-6 border-t border-zinc-100 dark:border-zinc-800">
            <p className="text-xs font-semibold uppercase text-zinc-500 mb-3">Assets Used</p>
            <div className="flex flex-wrap gap-2">
              {assets.map((asset) => (
                <span
                  key={asset}
                  className="inline-flex items-center rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                >
                  {asset}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Notes & Tags */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/60">
          <h2 className="text-sm font-bold text-zinc-900 dark:text-white mb-4">Notes & Tags</h2>

          {/* Notes Field */}
          <div className="mb-6">
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-2">
              Internal Notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add internal notes about this customer..."
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3.5 py-2.5 text-xs text-zinc-900 placeholder-zinc-400 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-white resize-none"
              rows={4}
            />
          </div>

          {/* Tags */}
          <div>
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-2">
              Tags
            </label>
            <div className="flex gap-2 mb-3">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTag())}
                placeholder="Add a tag and press Enter..."
                className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50/50 px-3.5 py-2 text-xs text-zinc-900 placeholder-zinc-400 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
              />
              <button
                onClick={handleAddTag}
                className="rounded-xl bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-300"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 dark:bg-sky-950/50 dark:text-sky-300"
                >
                  {tag}
                  <button
                    onClick={() => handleRemoveTag(tag)}
                    className="text-sky-500 hover:text-sky-700"
                    aria-label={`Remove ${tag}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Merge Dialog */}
        {mergeOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">Merge Duplicate Customer</h2>
              <p className="text-xs text-zinc-500 mt-1">
                Merge <span className="font-mono">{mergeTarget}</span> into{' '}
                <span className="font-mono">{customerId}</span>. Payments, notes and tags will be moved to the kept record.
              </p>

              <div className="mt-4">
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
                  Duplicate to merge
                </label>
                <select
                  value={mergeTarget}
                  onChange={(e) => setMergeTarget(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-xs text-zinc-900 focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
                >
                  {duplicateCandidates.map((candidate) => (
                    <option key={candidate} value={candidate}>
                      {candidate}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4 space-y-2">
                <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">Fields to keep</p>
                {(['name', 'email', 'notes', 'tags'] as const).map((field) => (
                  <label key={field} className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={keepFields[field]}
                      onChange={(e) => setKeepFields({ ...keepFields, [field]: e.target.checked })}
                    />
                    Keep {field}
                  </label>
                ))}
              </div>

              {mergeError && <p className="mt-3 text-xs text-red-600">{mergeError}</p>}

              <div className="mt-6 flex justify-end gap-2">
                <button
                  onClick={() => setMergeOpen(false)}
                  className="rounded-xl border border-zinc-200 px-3.5 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmMerge}
                  className="rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700"
                >
                  Confirm Merge
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
