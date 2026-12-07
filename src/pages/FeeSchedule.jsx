import { useEffect, useState } from "react";
import { doc, getDoc, getDocs, setDoc, addDoc, collection, query, where, writeBatch, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { DEFAULT_FEE, naira, scheduleId } from "../fees";

export default function FeeSchedule() {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const [period, setPeriod] = useState(null);
  const [amount, setAmount] = useState("");
  const [saved, setSaved] = useState(null);
  const [applyExisting, setApplyExisting] = useState(true);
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
    let text = "Set the school fee to " + naira(value) + " for " + period.session + " " + period.term + "?";
    if (applyExisting) text += "\n\nPupils who already have a fee account this term will also be changed to " + naira(value) + ". What they have paid is kept.";
    if (!window.confirm(text)) return;
    setBusy(true);
    try {
      const id = scheduleId(branchId, period.session, period.term);
      await setDoc(doc(db, "feeSchedules", id), {
        branchId, section, session: period.session, term: period.term,
        items: [{ name: "School fees", amount: value }],
        updatedBy: uid, updatedAt: serverTimestamp()
      });

      let changed = 0;
      if (applyExisting) {
        const snap = await getDocs(query(
          collection(db, "feeLedgers"),
          where("branchId", "==", branchId), where("session", "==", period.session), where("term", "==", period.term)
        ));
        for (let i = 0; i < snap.docs.length; i += 150) {
          const batch = writeBatch(db);
          snap.docs.slice(i, i + 150).forEach(d => {
            const paid = d.data().totalPaid;
            batch.update(d.ref, {
              feeItems: [{ name: "School fees", amount: value }],
              totalBilled: value,
              balance: value - paid,
              resultCleared: value - paid <= 0,
              updatedAt: serverTimestamp()
            });
          });
          await batch.commit();
        }
        changed = snap.docs.length;
      }

      await addDoc(collection(db, "auditLogs"), {
        actorUid: uid, actorRole: "cashier", branchId, section,
        action: "fee_set", targetType: "feeSchedule", targetId: id,
        reason: naira(value) + (applyExisting ? " (applied to " + changed + " existing accounts)" : ""), timestamp: serverTimestamp()
      });
      setSaved(value);
      setMsg("Saved." + (applyExisting ? " " + changed + " existing account(s) were changed to " + naira(value) + "." : " Existing accounts keep their old amount."));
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
      <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0" }}>
        <input type="checkbox" checked={applyExisting} onChange={e => setApplyExisting(e.target.checked)} style={{ padding: 0 }} />
        Also change pupils who already have a fee account this term
      </label>
      <button disabled={busy || !period}>{busy ? "Saving…" : "Save fee"}</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}
