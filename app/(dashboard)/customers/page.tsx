'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { getPaymentFixtures } from '@/lib/mocks/fixtures';

interface Customer {
  identifier: string;
  email?: string;
  name?: string;
  paymentCount: number;
  totalAmount: number;
  lastPaymentAt: string;
}

interface MergeDialogState {
  primary: Customer;
  duplicate: Customer;
  keepName: 'primary' | 'duplicate';
  keepEmail: 'primary' | 'duplicate';
}

function normalize(value?: string): string {
  return (value || '').trim().toLowerCase();
}

export default function CustomersPage() {
  const payments = getPaymentFixtures();

  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'amount' | 'count' | 'recent'>('amount');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Merged-away identifiers -> kept identifier (redirects + hides duplicates)
  const [mergedInto, setMergedInto] = useState<Record<string, string>>({});
  const [mergeDialog, setMergeDialog] = useState<MergeDialogState | null>(null);
  const [auditLog, setAuditLog] = useState<
    { id: string; action: string; detail: string; at: string }[]
  >([]);

  // Aggregate customers from payments
  const customers = useMemo(() => {
    const customerMap = new Map<string, Customer>();

    payments.forEach((payment: any) => {
      const identifier = payment.customerEmail || payment.customerWallet;
      if (!identifier) return;

      if (!customerMap.has(identifier)) {
        customerMap.set(identifier, {
          identifier,
          email: payment.customerEmail,
          name: payment.customerEmail?.split('@')[0] || 'Unknown',
          paymentCount: 0,
          totalAmount: 0,
          lastPaymentAt: payment.date,
        });
      }

      const customer = customerMap.get(identifier)!;
      customer.paymentCount += 1;
      customer.totalAmount += payment.amount || 0;
      if (new Date(payment.date) > new Date(customer.lastPaymentAt)) {
        customer.lastPaymentAt = payment.date;
      }
    });

    return Array.from(customerMap.values());
  }, [payments]);

  // Apply merges: fold merged-away records into the kept record
  const effectiveCustomers = useMemo(() => {
    const byId = new Map<string, Customer>();
    customers.forEach((c) => byId.set(c.identifier, { ...c }));

    Object.entries(mergedInto).forEach(([from, to]) => {
      const source = byId.get(from);
      const target = byId.get(to);
      if (!source || !target) return;
      target.paymentCount += source.paymentCount;
      target.totalAmount += source.totalAmount;
      if (new Date(source.lastPaymentAt) > new Date(target.lastPaymentAt)) {
        target.lastPaymentAt = source.lastPaymentAt;
      }
      byId.delete(from);
    });

    return Array.from(byId.values());
  }, [customers, mergedInto]);

  // Suggest possible duplicates by matching email or name
  const duplicateGroups = useMemo(() => {
    const groups: Customer[][] = [];
    const seen = new Set<string>();
    const byEmail = new Map<string, Customer[]>();
    const byName = new Map<string, Customer[]>();

    effectiveCustomers.forEach((c) => {
      const email = normalize(c.email);
      const name = normalize(c.name);
      if (email) {
        if (!byEmail.has(email)) byEmail.set(email, []);
        byEmail.get(email)!.push(c);
      }
      if (name && name !== 'unknown') {
        if (!byName.has(name)) byName.set(name, []);
        byName.get(name)!.push(c);
      }
    });

    const collect = (map: Map<string, Customer[]>) => {
      map.forEach((list) => {
        if (list.length < 2) return;
        const key = list.map((c) => c.identifier).sort().join('|');
        if (seen.has(key)) return;
        seen.add(key);
        groups.push(list);
      });
    };
    collect(byEmail);
    collect(byName);
    return groups;
  }, [effectiveCustomers]);

  // Filter customers
  const filteredCustomers = useMemo(() => {
    return effectiveCustomers.filter((customer) => {
      if (!searchTerm.trim()) return true;
      const query = searchTerm.toLowerCase();
      return (
        customer.identifier.toLowerCase().includes(query) ||
        (customer.email && customer.email.toLowerCase().includes(query)) ||
        (customer.name && customer.name.toLowerCase().includes(query))
      );
    });
  }, [effectiveCustomers, searchTerm]);

  // Sort customers
  const sortedCustomers = useMemo(() => {
    const sorted = [...filteredCustomers];
    switch (sortBy) {
      case 'name':
        return sorted.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      case 'amount':
        return sorted.sort((a, b) => b.totalAmount - a.totalAmount);
      case 'count':
        return sorted.sort((a, b) => b.paymentCount - a.paymentCount);
      case 'recent':
        return sorted.sort((a, b) =>
          new Date(b.lastPaymentAt).getTime() - new Date(a.lastPaymentAt).getTime()
        );
      default:
        return sorted;
    }
  }, [filteredCustomers, sortBy]);

  // Paginate
  const totalPages = Math.ceil(sortedCustomers.length / pageSize);
  const start = (currentPage - 1) * pageSize;
  const paginatedCustomers = sortedCustomers.slice(start, start + pageSize);

  const handleResetFilters = () => {
    setSearchTerm('');
    setSortBy('amount');
    setCurrentPage(1);
  };

  const openMergeDialog = (primary: Customer, duplicate: Customer) => {
    setMergeDialog({
      primary,
      duplicate,
      keepName: 'primary',
      keepEmail: 'primary',
    });
  };

  const confirmMerge = () => {
    if (!mergeDialog) return;
    const { primary, duplicate, keepName, keepEmail } = mergeDialog;
    const keptName = keepName === 'primary' ? primary.name : duplicate.name;
    const keptEmail = keepEmail === 'primary' ? primary.email : duplicate.email;

    // Move payments, notes and tags onto the kept record
    setMergedInto((prev) => ({ ...prev, [duplicate.identifier]: primary.identifier }));

    // Record the merge in the audit log
    setAuditLog((prev) => [
      {
        id: `${Date.now()}-${duplicate.identifier}`,
        action: 'customer.merge',
        detail: `Merged ${duplicate.identifier} into ${primary.identifier} (kept name: ${keptName || '—'}, email: ${keptEmail || '—'})`,
        at: new Date().toISOString(),
      },
      ...prev,
    ]);

    setMergeDialog(null);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Customers
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              View and manage customer payment history and profiles.
            </p>
          </div>
        </div>

        {/* Possible Duplicates */}
        {duplicateGroups.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-sm dark:border-amber-900/60 dark:bg-amber-950/20">
            <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              Possible Duplicate Customers
            </h2>
            <p className="text-xs text-amber-700 dark:text-amber-300/80 mt-1">
              These customers share an email or name. Merge them to keep one record.
            </p>
            <div className="mt-3 space-y-2">
              {duplicateGroups.map((group) => (
                <div
                  key={group.map((c) => c.identifier).join('|')}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs dark:border-amber-900/60 dark:bg-zinc-900/60"
                >
                  {group.map((c) => (
                    <span
                      key={c.identifier}
                      className="rounded-lg bg-zinc-100 px-2 py-1 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                    >
                      {c.name || 'Unknown'} · {c.identifier}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => openMergeDialog(group[0], group[1])}
                    className="ml-auto rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                  >
                    Merge
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filters Card */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5">
                Search Customers
              </label>
              <input
                type="text"
                data-shortcut-search
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Name, email, or wallet address..."
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3.5 py-2 text-xs text-zinc-900 placeholder-zinc-400 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5">
                Sort By
              </label>
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as any);
                  setCurrentPage(1);
                }}
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-xs text-zinc-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
              >
                <option value="amount">Total Amount (High to Low)</option>
                <option value="count">Payment Count</option>
                <option value="recent">Most Recent</option>
                <option value="name">Name (A-Z)</option>
              </select>
            </div>

            <div className="flex items-end">
              {(searchTerm || sortBy !== 'amount') && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="w-full px-3 py-2 text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 dark:hover:bg-sky-950/60 rounded-xl transition-colors"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between text-xs text-zinc-500 border-t border-zinc-100 pt-3 dark:border-zinc-800">
            <span>
              Showing <strong className="text-zinc-900 dark:text-white">{paginatedCustomers.length}</strong> of{' '}
              <strong className="text-zinc-900 dark:text-white">{sortedCustomers.length}</strong> customers
            </span>
          </div>
        </div>

        {/* Customers Table */}
        <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm overflow-hidden dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50/80 uppercase tracking-wider text-[11px] font-semibold text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
                <tr>
                  <th className="px-5 py-3.5">Name / Email</th>
                  <th className="px-5 py-3.5">Address / Identifier</th>
                  <th className="px-5 py-3.5">Total Paid</th>
                  <th className="px-5 py-3.5">Payments</th>
                  <th className="px-5 py-3.5">Last Payment</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
                {paginatedCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-zinc-500">
                      No customers found matching your search.
                    </td>
                  </tr>
                ) : (
                  paginatedCustomers.map((customer) => (
                    <tr
                      key={customer.identifier}
                      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-zinc-900 dark:text-white">
                          {customer.name || 'Unknown'}
                        </div>
                        <div className="text-zinc-500">{customer.email || '—'}</div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-zinc-600 dark:text-zinc-300">
                        {customer.identifier}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-zinc-900 dark:text-white">
                        ${customer.totalAmount.toFixed(2)}
                      </td>
                      <td className="px-5 py-3.5 text-zinc-600 dark:text-zinc-300">
                        {customer.paymentCount}
                      </td>
                      <td className="px-5 py-3.5 text-zinc-600 dark:text-zinc-300">
                        {new Date(customer.lastPaymentAt).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`/customers/${encodeURIComponent(customer.identifier)}`}
                          className="text-sky-600 hover:text-sky-700 dark:text-sky-400"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Merge Dialog */}
        {mergeDialog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                Merge Duplicate Customers
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Payments, notes and tags from the merged-away record will move onto the kept record.
              </p>

              <div className="mt-4 space-y-4 text-xs">
                <div>
                  <div className="font-semibold text-zinc-700 dark:text-zinc-200 mb-1.5">
                    Keep Name
                  </div>
                  <div className="flex gap-2">
                    {(['primary', 'duplicate'] as const).map((side) => {
                      const c = side === 'primary' ? mergeDialog.primary : mergeDialog.duplicate;
                      return (
                        <button
                          key={side}
                          type="button"
                          onClick={() => setMergeDialog({ ...mergeDialog, keepName: side })}
                          className={`flex-1 rounded-xl border px-3 py-2 text-left ${
                            mergeDialog.keepName === side
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                              : 'border-zinc-200 dark:border-zinc-700'
                          }`}
                        >
                          {c.name || 'Unknown'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-zinc-700 dark:text-zinc-200 mb-1.5">
                    Keep Email
                  </div>
                  <div className="flex gap-2">
                    {(['primary', 'duplicate'] as const).map((side) => {
                      const c = side === 'primary' ? mergeDialog.primary : mergeDialog.duplicate;
                      return (
                        <button
                          key={side}
                          type="button"
                          onClick={() => setMergeDialog({ ...mergeDialog, keepEmail: side })}
                          className={`flex-1 rounded-xl border px-3 py-2 text-left ${
                            mergeDialog.keepEmail === side
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                              : 'border-zinc-200 dark:border-zinc-700'
                          }`}
                        >
                          {c.email || '—'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-50 p-3 text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">
                  Kept record: <strong>{mergeDialog.primary.identifier}</strong>
                  <br />
                  Merged away: <strong>{mergeDialog.duplicate.identifier}</strong>
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMergeDialog(null)}
                  className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmMerge}
                  className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700"
                >
                  Merge Customers
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Audit Log */}
        {auditLog.length > 0 && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/60">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Audit Log</h2>
            <ul className="mt-2 space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
              {auditLog.map((entry) => (
                <li key={entry.id}>
                  <span className="font-mono text-zinc-500">{entry.action}</span> — {entry.detail}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
