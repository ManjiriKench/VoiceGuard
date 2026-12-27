import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Lock,
  PhoneCall,
  Plus,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  Button,
  PageHeader,
  RiskBadge,
  TransactionStatusBadge,
} from '@/components/ui';
import { useVoiceGuard } from '@/services/store';
import { approveTransactionApi, verifyTransactionApi } from '@/services/api';
import { formatDateTime, formatINR } from '@/utils/format';
import { cn } from '@/utils/cn';

const VERIFICATION_METHODS = [
  'Callback to registered corporate directory number',
  'In-person executive confirmation',
  'Signed out-of-band MFA approval ticket',
  'Dual-custody treasury secondary approver',
];

export function TransactionsPage() {
  const {
    transactions,
    health,
    verifyTransaction,
    approveTransaction,
    escalateTransaction,
    rejectTransaction,
    addTransaction,
    pushToast,
  } = useVoiceGuard();

  const [selectedId, setSelectedId] = useState<string>(transactions[0]?.id || '');
  const [method, setMethod] = useState(VERIFICATION_METHODS[0]);
  const [notes, setNotes] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);

  const [newTx, setNewTx] = useState({
    claimed_caller: 'Rajesh Kulkarni',
    claimed_role: 'Company CFO',
    beneficiary: 'Apex Global Infra Pvt Ltd',
    purpose: 'Urgent vendor settlement',
    amount: 1500000,
    risk_level: 'HIGH' as 'HIGH' | 'LOW',
  });

  const selected = transactions.find((t) => t.id === selectedId) || transactions[0];

  const handleRecordVerification = async () => {
    if (!selected) return;
    try {
      if (health.reachable) {
        await verifyTransactionApi(selected.id, { method, notes }, true);
      }
      verifyTransaction(selected.id, method, notes || 'Confirmed independently (simulation).');
      setNotes('');
    } catch {
      pushToast({ title: 'Verification failed', description: 'Backend rejected verification request.', variant: 'error' });
    }
  };

  const handleApprove = async () => {
    if (!selected) return;
    if (health.reachable) {
      const resp = await approveTransactionApi(selected.id, true);
      if (resp && !resp.approved) {
        pushToast({ title: 'Blocked by backend', description: resp.reason, variant: 'error' });
        return;
      }
    }
    approveTransaction(selected.id);
  };

  const handleCreateSimulated = () => {
    const id = `TXN-SIM-${Date.now().toString().slice(-5)}`;
    const now = new Date().toISOString();
    const isHigh = newTx.risk_level === 'HIGH';
    addTransaction({
      id,
      session_id: null,
      reference: `SIM-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${id.slice(-3)}`,
      claimed_caller: newTx.claimed_caller,
      claimed_role: newTx.claimed_role,
      beneficiary: newTx.beneficiary,
      purpose: newTx.purpose,
      amount: newTx.amount,
      currency: 'INR',
      risk_level: isHigh ? 'HIGH' : 'LOW',
      risk_index: isHigh ? 82 : 16,
      synthetic_score: isHigh ? 0.84 : 0.12,
      speaker_similarity: null,
      context_sensitivity: newTx.amount >= 500000 ? 'CRITICAL' : 'LOW',
      status: isHigh ? 'PAUSED' : 'ALLOWED',
      policy_reason: isHigh
        ? 'Suspicious voice evidence and high-value request require independent verification.'
        : 'Low synthetic speech indicators. Normal approval policy applies.',
      verification_method: null,
      verification_notes: '',
      verified_at: null,
      approved_at: null,
      created_at: now,
      updated_at: now,
      is_simulated: true,
    });
    setSelectedId(id);
    setShowNewForm(false);
    pushToast({ title: 'Simulated transaction created', description: `${id} (${formatINR(newTx.amount)})`, variant: 'info' });
  };

  const requiresVerification =
    selected &&
    (selected.risk_level === 'HIGH' || selected.risk_level === 'VERIFY' || selected.risk_level === 'INSUFFICIENT_EVIDENCE');
  const approvalLocked = Boolean(
    selected &&
      (selected.status === 'PAUSED' || selected.status === 'ESCALATED' || selected.status === 'REJECTED') &&
      requiresVerification
  );

  return (
    <div>
      <PageHeader
        title="Transaction Protection"
        description="Pre-transaction fraud prevention control enforcing independent identity verification before sensitive approvals."
        actions={
          <Button variant="secondary" onClick={() => setShowNewForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            New Simulated Request
          </Button>
        }
      />

      {showNewForm ? (
        <div className="vg-card p-5 mb-5 border-neutral-200/30 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Create Simulated Transaction Request</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNewTx({ ...newTx, risk_level: 'LOW' })}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer',
                  newTx.risk_level === 'LOW'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-neutral-700 bg-neutral-900 text-neutral-400'
                )}
              >
                Low-risk interaction
              </button>
              <button
                type="button"
                onClick={() => setNewTx({ ...newTx, risk_level: 'HIGH' })}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer',
                  newTx.risk_level === 'HIGH'
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    : 'border-neutral-700 bg-neutral-900 text-neutral-400'
                )}
              >
                High-risk interaction
              </button>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              value={newTx.claimed_caller}
              onChange={(e) => setNewTx({ ...newTx, claimed_caller: e.target.value })}
              placeholder="Claimed caller"
              className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
            />
            <input
              value={newTx.claimed_role}
              onChange={(e) => setNewTx({ ...newTx, claimed_role: e.target.value })}
              placeholder="Claimed role"
              className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
            />
            <input
              value={newTx.beneficiary}
              onChange={(e) => setNewTx({ ...newTx, beneficiary: e.target.value })}
              placeholder="Beneficiary"
              className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
            />
            <input
              type="number"
              value={newTx.amount}
              onChange={(e) => setNewTx({ ...newTx, amount: Math.max(0, Number(e.target.value) || 0) })}
              placeholder="Amount (INR)"
              className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-2 text-xs font-mono text-white focus:border-neutral-300/60 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setShowNewForm(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreateSimulated}>
              Create Request
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left list */}
        <div className="xl:col-span-5 space-y-3">
          {transactions.map((tx) => {
            const active = selected?.id === tx.id;
            return (
              <button
                key={tx.id}
                type="button"
                onClick={() => setSelectedId(tx.id)}
                className={cn(
                  'w-full text-left vg-card p-4 transition-all cursor-pointer',
                  active ? 'border-neutral-300/60 ring-1 ring-neutral-200/30' : 'hover:border-neutral-700'
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-lg font-bold font-mono text-white tabular-nums">
                      {formatINR(tx.amount)}
                    </p>
                    <p className="text-xs font-medium text-neutral-200 mt-0.5 truncate">
                      {tx.claimed_caller} · {tx.claimed_role}
                    </p>
                    <p className="text-[11px] text-neutral-400 mt-0.5 truncate">{tx.purpose}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <TransactionStatusBadge status={tx.status} />
                    <RiskBadge level={tx.risk_level} size="xs" />
                  </div>
                </div>
                <div className="mt-3 pt-2.5 border-t border-neutral-800/70 flex items-center justify-between text-[11px] font-mono text-neutral-500">
                  <span>{tx.reference}</span>
                  <span>{formatDateTime(tx.created_at)}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right policy enforcement panel */}
        <div className="xl:col-span-7">
          {selected ? (
            <div className="vg-card p-6 space-y-6">
              {/* Top summary */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-800/70 pb-5">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono text-neutral-300">{selected.reference}</span>
                    <TransactionStatusBadge status={selected.status} />
                    <RiskBadge level={selected.risk_level} size="xs" />
                  </div>
                  <h2 className="mt-2 text-3xl font-extrabold font-mono text-white tabular-nums">
                    {formatINR(selected.amount)}
                  </h2>
                  <p className="text-sm text-neutral-300 mt-1">
                    Beneficiary: <strong className="text-white">{selected.beneficiary}</strong>
                  </p>
                </div>

                <div className="text-left sm:text-right space-y-1 text-xs">
                  <p className="text-neutral-400">
                    Claimed caller: <span className="text-neutral-100 font-medium">{selected.claimed_caller}</span>
                  </p>
                  <p className="text-neutral-400">
                    Role: <span className="text-neutral-100 font-medium">{selected.claimed_role}</span>
                  </p>
                  <p className="text-neutral-400">
                    Purpose: <span className="text-neutral-100 font-medium">{selected.purpose}</span>
                  </p>
                </div>
              </div>

              {/* Policy state alert */}
              <div
                className={cn(
                  'rounded-xl border p-4 flex items-start gap-3.5',
                  selected.status === 'PAUSED'
                    ? 'border-rose-500/40 bg-rose-500/12'
                    : selected.status === 'VERIFIED' || selected.status === 'APPROVED_SIMULATED' || selected.status === 'ALLOWED'
                      ? 'border-emerald-500/35 bg-emerald-500/10'
                      : selected.status === 'ESCALATED'
                        ? 'border-amber-500/35 bg-amber-500/10'
                        : 'border-neutral-700 bg-neutral-900'
                )}
              >
                {selected.status === 'PAUSED' ? (
                  <Lock className="h-5 w-5 text-rose-300 shrink-0 mt-0.5" />
                ) : selected.status === 'VERIFIED' || selected.status === 'APPROVED_SIMULATED' || selected.status === 'ALLOWED' ? (
                  <ShieldCheck className="h-5 w-5 text-emerald-300 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
                )}
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {selected.status === 'PAUSED'
                      ? 'Transaction paused — independent verification required'
                      : selected.status === 'VERIFIED'
                        ? 'Independent verification recorded (simulation)'
                        : selected.status === 'APPROVED_SIMULATED'
                          ? 'Simulated transaction approved'
                          : selected.status === 'ALLOWED'
                            ? 'Low-risk interaction — standard approval policy'
                            : selected.status === 'ESCALATED'
                              ? 'Escalated to Security Operations'
                              : 'Transaction rejected'}
                  </h3>
                  <p className="mt-1 text-xs text-neutral-200/90 leading-relaxed">{selected.policy_reason}</p>
                </div>
              </div>

              {/* Separate voice evidence metrics */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-neutral-400">Risk Index</p>
                  <p className="mt-1 text-lg font-mono font-bold text-white tabular-nums">
                    {selected.risk_index === null ? '—' : `${selected.risk_index} / 100`}
                  </p>
                </div>
                <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-neutral-400">Synthetic Score</p>
                  <p className="mt-1 text-lg font-mono font-bold text-white tabular-nums">
                    {selected.synthetic_score === null ? 'N/A' : selected.synthetic_score.toFixed(2)}
                  </p>
                </div>
                <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-neutral-400">Context</p>
                  <p className="mt-1 text-lg font-mono font-bold text-amber-300">
                    {selected.context_sensitivity}
                  </p>
                </div>
              </div>

              {/* Independent Verification Step */}
              {selected.status === 'PAUSED' ? (
                <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <PhoneCall className="h-4 w-4 text-neutral-300" />
                    Step 1 — Record Independent Verification (Simulation)
                  </div>

                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">Out-of-Band Method</label>
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                      className="w-full rounded-lg border border-neutral-700/80 bg-neutral-950 px-3 py-2 text-xs text-white focus:border-neutral-300/60 focus:outline-none"
                    >
                      {VERIFICATION_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">Verification Notes</label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g., Called registered CFO corporate mobile directly and confirmed invoice #..."
                      className="w-full rounded-lg border border-neutral-700/80 bg-neutral-950 px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-300/60 focus:outline-none resize-none"
                    />
                  </div>

                  <Button variant="secondary" onClick={handleRecordVerification}>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    Record Successful Independent Verification (Simulation)
                  </Button>
                </div>
              ) : selected.verified_at ? (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs text-emerald-100/90 space-y-1">
                  <p className="font-semibold text-emerald-300">
                    Verification Recorded · {formatDateTime(selected.verified_at)}
                  </p>
                  <p>Method: {selected.verification_method}</p>
                  {selected.verification_notes ? <p>Notes: {selected.verification_notes}</p> : null}
                </div>
              ) : null}

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-neutral-800/70">
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={selected.status === 'APPROVED_SIMULATED' || selected.status === 'REJECTED'}
                    onClick={() => escalateTransaction(selected.id)}
                  >
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                    Escalate
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={selected.status === 'APPROVED_SIMULATED' || selected.status === 'REJECTED'}
                    onClick={() => rejectTransaction(selected.id)}
                  >
                    <Ban className="h-3.5 w-3.5 text-rose-400" />
                    Reject Transfer
                  </Button>
                </div>

                <Button
                  variant={approvalLocked ? 'danger' : 'success'}
                  disabled={approvalLocked || selected.status === 'APPROVED_SIMULATED' || selected.status === 'REJECTED'}
                  onClick={handleApprove}
                >
                  {approvalLocked ? <Lock className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  {selected.status === 'APPROVED_SIMULATED'
                    ? 'Approved (Simulation)'
                    : approvalLocked
                      ? 'Approval Locked Pending Verification'
                      : 'Approve Simulated Transaction'}
                </Button>
              </div>

              <p className="text-[11px] text-neutral-500 leading-relaxed">
                No real payment or identity verification occurs in this simulated interface. When connected to the
                FastAPI backend, final approval checks are strictly enforced server-side via{' '}
                <code className="font-mono text-neutral-400">POST /api/transactions/{'{id}'}/approve</code> — not just
                via a disabled button.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
