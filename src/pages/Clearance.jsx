import { useState } from "react";
import { doc, runTransaction, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { DEFAULT_FEE, scheduleId, ledgerId } from "../fees";

// Lets the Cashier release a pupil's results by hand (waiver or instalment plan) or lock them again.
// ledger is the pupil's fee account for this term, or undefined if none exists yet.
export default function Clearance({ student, ledger, period, branchId, section, uid, onClose }) {
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const released = !!(ledger && ledger.resultCleared);

  async function change(release) {
    setMsg("");
    if (!reason.trim()) return setMsg("Please write the reason first.");
    const words = release ? "release the results of " : "lock the results of ";
    if (!window.confirm("Are you sure you want to " + words + student.fullName + "?")) return;
    setBusy(true);
    try {
      await runTransaction(db, async tx => {
        const lRef = doc(db, "feeLedgers", ledgerId(period.session, period.term, student.id));
        const schedRef = doc(db, "feeSchedules", scheduleId(branchId, period.session, period.term));
        const lSnap = await tx.get(lRef);
        const schedSnap = await tx.get(schedRef);

        const note = { clearanceReason: reason.trim(), clearedByUid: uid, clearedAt: serverTimestamp(), updatedAt: serverTimestamp() };

        if (lSnap.exists()) {
          if (!release && lSnap.data().balance <= 0) throw new Error("fully-paid");
          tx.update(lRef, { resultCleared: release, ...note });
        } else {
          if (!release) throw new Error("nothing-to-lock");
          const items = schedSnap.exists() ? schedSnap.data().items : [{ name: "School fees", amount: DEFAULT_FEE[section] }];
          const billed = items.reduce((sum, i) => sum + i.amount, 0);
          tx.set(lRef, {
            session: period.session, term: period.term, section, branchId, studentId: student.id,
            studentAuthUid: student.studentAuthUid || null,
            feeItems: items, totalBilled: billed, totalPaid: 0, balance: billed,
            payments: [], createdAt: serverTimestamp(), resultCleared: true, ...note
          });
        }
        tx.set(doc(collection(db, "auditLogs")), {
          actorUid: uid, actorRole: "cashier", branchId, section, action: "result_clearance_changed",
          targetType: "feeLedger", targetId: lRef.id,
          reason: (release ? "Released: " : "Locked: ") + reason.trim(), timestamp: serverTimestamp()
        });
      });
      onClose(true);
    } catch (err) {
      if (err.message === "fully-paid") setMsg("This pupil has paid in full, so the results cannot be locked.");
      else if (err.message === "nothing-to-lock") setMsg("The results are already locked.");
      else setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2>Results for {student.fullName}</h2>
      <p>{student.admissionNo} · {period.session} {period.term}</p>
      <p>Report card is now: <b>{released ? "Released" : "Locked"}</b></p>
      {ledger && <p>Balance: <b>{ledger.balance}</b> naira</p>}
      {ledger && ledger.clearanceReason && <p><small>Last manual change reason: {ledger.clearanceReason}</small></p>}
      <div className="field"><label>Reason (for example: fee waiver approved by the Director)</label>
        <input value={reason} onChange={e => setReason(e.target.value)} /></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {!released && <button disabled={busy} onClick={() => change(true)}>Release results</button>}
        {released && <button disabled={busy} style={{ background: "#a4262c", borderColor: "#a4262c" }} onClick={() => change(false)}>Lock results</button>}
        <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} disabled={busy} onClick={() => onClose(false)}>Close</button>
      </div>
      {msg && <p role="alert" className="err">{msg}</p>}
    </div>
  );
}
