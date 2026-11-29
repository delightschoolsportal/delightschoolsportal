import { useEffect, useState } from "react";
import { doc, getDoc, setDoc, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { DEFAULT_FEE, naira, scheduleId } from "../fees";

export default function FeeSchedule() {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const [period, setPeriod] = useState(null);
  const [amount, setAmount] = useState("");
  const [saved, setSaved] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const cfg = await getDoc(doc(db, "academicConfig", "active"));
    if (!cfg.exists()) return setMsg("The Director has not set the current session and term yet.");
    const p = cfg.data();
    setPeriod(p);
    const snap = await getDoc(doc(db, "feeSchedules", scheduleId(branchId, p.session, p.term)));
    const current = snap.exists() ? snap.data().items[0].amount : DEFAULT_FEE[section];
    setSaved(current);
    setAmount(String(current));
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the fee.")); }, []);

  async function save(e) {
    e.preventDefault();
    setMsg("");
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 0) return setMsg("Please type a valid amount.");
    if (!window.confirm("Set the school fee to " + naira(value) + " for " + period.session + " " + period.term + "?")) return;
    setBusy(true);
    try {
      await setDoc(doc(db, "feeSchedules", scheduleId(branchId, period.session, period.term)), {
        branchId, section, session: period.session, term: period.term,
        items: [{ name: "School fees", amount: value }],
        updatedBy: uid, updatedAt: serverTimestamp()
      });
      await addDoc(collection(db, "auditLogs"), {
        actorUid: uid, actorRole: "cashier", branchId, section,
        action: "fee_set", targetType: "feeSchedule", targetId: scheduleId(branchId, period.session, period.term),
        reason: naira(value), timestamp: serverTimestamp()
      });
      setSaved(value);
      setMsg("Saved. Pupils who already have a fee account this term keep the amount they were billed.");
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>School fee for this term</h2>
      {period && <p>{period.session} · {period.term}. Current fee: <b>{naira(saved)}</b></p>}
      <div className="field"><label>Fee amount (₦)</label>
        <input required inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9]/g, ""))} /></div>
      <button disabled={busy || !period}>{busy ? "Saving…" : "Save fee"}</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}
