'use client';

import React, { use, useState, useEffect } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ReceiptPreviewModal from '@/components/ReceiptPreviewModal';
import { PaymentRecord } from '@/lib/types';
import { PaymentStatusBadge } from '@/components/payments/PaymentStatusBadge';
import { INITIAL_PAYMENTS } from '@/lib/mockData';
import { downloadPaymentReceipt } from '@/lib/pdfReceipt';
import { useFormat } from '@/lib/i18n/use-format';

interface PaymentDetailPageProps {
  params: Promise<{ id: string }>;
}

interface PaymentNote {
  id: string;
  paymentId: string;
  author: string;
  body: string;
  createdAt: string;
  mentions: string[];
}

const TEAM_MEMBERS = ['alice', 'bob', 'carol', 'dave'];

const INITIAL_NOTES: Record<string, PaymentNote[]> = {};

export default function PaymentDetailPage({ params }: PaymentDetailPageProps) {
  const f = useFormat();
  const resolvedParams =
    params && typeof (params as any).then === 'function'
      ? use(params)
      : (params as any);
  const paymentId = resolvedParams?.id || '';

  const [payment, setPayment] = useState<PaymentRecord | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [notes, setNotes] = useState<PaymentNote[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [notifications, setNotifications] = useState<string[]>([]);
  const currentUser = 'alice';

  useEffect(() => {
    const found = INITIAL_PAYMENTS.find((p) => p.id === paymentId);
    if (found) {
      setPayment(found);
      setNotes(INITIAL_NOTES[paymentId] ?? []);
    } else {
      notFound();
    }
  }, [paymentId]);

  const extractMentions = (text: string): string[] => {
    const matches = text.match(/@([a-zA-Z0-9_-]+)/g) || [];
    return Array.from(new Set(matches.map((m) => m.slice(1))));
  };

  const handleAddNote = () => {
    const body = noteDraft.trim();
    if (!body) return;
    const mentions = extractMentions(body);
    const newNote: PaymentNote = {
      id: `note-${Date.now()}`,
      paymentId,
      author: currentUser,
      body,
      createdAt: new Date().toISOString(),
      mentions,
    };
    setNotes((prev) => [...prev, newNote]);
    if (mentions.length > 0) {
      setNotifications((prev) => [
        ...prev,
        ...mentions.map((m) => `Notification sent to @${m} about payment ${paymentId}`),
      ]);
    }
    setNoteDraft('');
  };

  const handleStartEdit = (note: PaymentNote) => {
    setEditingNoteId(note.id);
    setEditingBody(note.body);
  };

  const handleSaveEdit = (noteId: string) => {
    const body = editingBody.trim();
    if (!body) return;
    const mentions = extractMentions(body);
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, body, mentions } : n))
    );
    if (mentions.length > 0) {
      setNotifications((prev) => [
        ...prev,
        ...mentions.map((m) => `Notification sent to @${m} about payment ${paymentId}`),
      ]);
    }
    setEditingNoteId(null);
    setEditingBody('');
  };

  const handleDeleteNote = (noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  if (!payment) {
    return (
      <>
        <div className="py-12 text-center text-zinc-500">Loading payment details...</div>
      </>
    );
  }

  const stellarUrl =
    payment.stellarExpertUrl ||
    `https://stellar.expert/explorer/testnet/tx/${payment.txHash}`;

  return (
    <>
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Breadcrumb Navigation */}
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <Link href="/payments" className="hover:text-zinc-900 dark:hover:text-white">
            Payments
          </Link>
          <span>/</span>
          <span className="font-mono text-zinc-900 dark:text-white">{payment.id}</span>
        </div>

        {/* Header with Title and "Download Receipt" Button */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Payment Detail
            </h1>
            <p className="font-mono text-xs text-zinc-500 mt-1">{payment.id}</p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsPreviewOpen(true)}
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
            >
              Preview Receipt
            </button>
            <button
              type="button"
              id="download-receipt-button"
              onClick={() => downloadPaymentReceipt(payment)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#000F24] px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-zinc-800 transition-colors dark:bg-[#55C2FF] dark:text-black dark:hover:bg-[#A5D4FF]"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                />
              </svg>
              Download Receipt (PDF)
            </button>
          </div>
        </div>

        {/* Amount & Status Hero Card */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                Payment Amount
              </span>
              <div className="text-3xl font-extrabold text-[#000F24] dark:text-white mt-1">
                {f.amount(payment.amount, payment.asset, { withCode: false })}{' '}
                <span className="text-xl font-bold text-sky-600 dark:text-sky-400">
                  {payment.asset}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <PaymentStatusBadge status={payment.status} size="md" />
            </div>
          </div>
        </div>

        {/* Fee Breakdown & Settlement Card (Issue #77) */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/60 space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3 dark:border-zinc-800">
            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-500">
              Fee Breakdown & Net Settlement
            </h2>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Settled Non-Custodial
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
              <span className="text-zinc-500">Gross Payment Amount</span>
              <span className="font-semibold text-zinc-900 dark:text-white">
                ${Number(payment.amount).toFixed(2)} {payment.asset}
              </span>
            </div>

            <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
              <span className="text-zinc-500">FacilPay Platform Fee (1.0%)</span>
              <span className="font-medium text-rose-600 dark:text-rose-400">
                -${(Number(payment.amount) * 0.01).toFixed(2)} {payment.asset}
              </span>
            </div>

            <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
              <span className="text-zinc-500">Stellar Network Fee</span>
              <span className="font-medium text-zinc-900 dark:text-white">
                {(payment.fee ?? 0.00001).toFixed(5)} XLM (~$0.00012 USD)
              </span>
            </div>

            <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
              <span className="text-zinc-500">Conversion Rate</span>
              <span className="font-mono text-zinc-700 dark:text-zinc-300">
                {payment.asset === 'USDC'
                  ? '1 USDC = 1.0000 USD'
                  : payment.asset === 'XLM'
                  ? '1 XLM = 0.1250 USD'
                  : '1 EURC = 1.0800 USD'}
              </span>
            </div>

            <div className="flex justify-between pt-2 text-sm font-bold border-t border-zinc-200 dark:border-zinc-700">
              <span className="text-zinc-900 dark:text-white">Net Merchant Received</span>
              <span className="text-emerald-600 dark:text-emerald-400">
                ${(Number(payment.amount) * 0.99).toFixed(2)} {payment.asset}
              </span>
            </div>
          </div>
        </div>

        {/* Internal Notes & Comments (Issue #193) */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/60 space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3 dark:border-zinc-800">
            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-500">
              Internal Notes
            </h2>
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              Internal only — never shown to customers or receipts
            </span>
          </div>

          {notifications.length > 0 && (
            <div className="space-y-1 rounded-lg bg-sky-50 p-3 text-xs text-sky-700 dark:bg-sky-900/30 dark:text-sky-300">
              {notifications.map((n, i) => (
                <div key={i}>{n}</div>
              ))}
            </div>
          )}

          <div className="space-y-3">
            {notes.length === 0 && (
              <p className="text-xs text-zinc-500">No internal notes yet.</p>
            )}
            {notes.map((note) => (
              <div
                key={note.id}
                className="rounded-xl border border-zinc-100 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-900 dark:text-white">
                    @{note.author}
                  </span>
                  <span className="text-zinc-400">
                    {new Date(note.createdAt).toLocaleString()}
                  </span>
                </div>
                {editingNoteId === note.id ? (
                  <div className="mt-2 space-y-2">
                    <textarea
                      value={editingBody}
                      onChange={(e) => setEditingBody(e.target.value)}
                      rows={2}
                      className="w-full rounded-lg border border-zinc-200 bg-white p-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(note.id)}
                        className="rounded-lg bg-[#000F24] px-3 py-1.5 text-xs font-semibold text-white dark:bg-[#55C2FF] dark:text-black"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteId(null);
                          setEditingBody('');
                        }}
                        className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1 whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">
                    {note.body}
                  </p>
                )}
                {note.author === currentUser && editingNoteId !== note.id && (
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleStartEdit(note)}
                      className="text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(note.id)}
                      className="text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={2}
              placeholder="Add an internal note... Use @username to mention a team member"
              className="w-full rounded-lg border border-zinc-200 bg-white p-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
            />
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-zinc-400">
                Mention: {TEAM_MEMBERS.map((m) => `@${m}`).join(', ')}
              </span>
              <button
                type="button"
                onClick={handleAddNote}
                className="rounded-lg bg-[#000F24] px-4 py-2 text-xs font-semibold text-white dark:bg-[#55C2FF] dark:text-black"
              >
                Add Note
              </button>
            </div>
          </div>
        </div>

        {/* Payment & Merchant Information Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Transaction Metadata */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/60 space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-500">
              Payment Information
            </h2>
            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
                <span className="text-zinc-500">Payment ID</span>
                <span className="font-mono text-zinc-900 dark:text-white">{payment.id}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
                <span className="text-zinc-500">Transaction Hash</span>
                <a
                  href={stellarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-sky-600 hover:underline dark:text-sky-400"
                >
                  {payment.txHash?.slice(0, 12)}...
                </a>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-800">
                <span className="text-zinc-500">Status</span>
                <span className="font-semibold text-zinc-900 dark:text-white">
                  {payment.status}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {isPreviewOpen && (
        <ReceiptPreviewModal
          payment={payment}
          onClose={() => setIsPreviewOpen(false)}
        />
      )}
    </>
  );
}
