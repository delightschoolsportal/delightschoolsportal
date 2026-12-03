import { useEffect, useState } from "react";
import { doc, runTransaction, collection, query, where, getDocs, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { Shell } from "../components";
import { classOptions } from "../branches";
import { DEFAULT_FEE, naira, scheduleId, ledgerId } from "../fees";
import Section from "./Section";
import FeeSchedule from "./FeeSchedule";
import FeeReport from "./FeeReport";
import Receipt from "./Receipt";
import Clearance from "./Clearance";

const METHODS = ["Cash", "POS", "Bank Transfer"];

// Receipt number like RCT/DA/MAIN/2026/0001
function receiptNumber(branchId, year, n) {
  const [pre, code] = branchId.split("_");
  return "RCT/" + (pre === "PRI" ? "DA" : "DS") + "/" + code + "/" + year + "/" + String(n).padStart(4, "0");
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export default function Cashier() {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const classes = classOptions(section);
  const classNames = Object.fromEntries(classes);

  const [period, setPeriod] = useState(null);
  const [students, setStudents] = useState([]);
  const [ledgers, setLedgers] = useState({});
  const [current, setCurrent] = useState(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState(null);
  const [clearing, setClearing] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [f, setF] = useState({ amount: "", method: "Cash", referenceNo: "", date: today(), note: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });

  async function load() {
    const cfg = await getDocs(query(collection(db, "academicConfig")));
    const active = cfg.docs.find(d => d.id === "active");
    if (!active) return setMsg("The Director has not set the current session and term yet.");
    const p = active.data();
    setPeriod(p);

    const sSnap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId)));
    const rows = sSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.status === "active");
    rows.sort((a, b) => a.fullName.localeCompare(b.fullName));
    setStudents(rows);

    const lSnap = await getDocs(query(
      collection(db, "feeLedgers"),
      where("branchId", "==", branchId), where("session", "==", p.session), where("term", "==", p.term)
    ));
    const map = {};
    lSnap.docs.forEach(d => { map[d.data().studentId] = d.data(); });
    setLedgers(map);
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the page.")); }, []);

  // One group per class that has pupils, in class order
  const groups = classes
    .map(([code, name]) => ({ code, name, rows: students.filter(s => s.classId === branchId + "_" + code) }))
    .filter(g => g.rows.length > 0);

  // Start on the first class that has pupils
  useEffect(() => {
    if (current === null && groups.length > 0) setCurrent(groups[0].code);
  }, [students]);

  const q = search.trim().toLowerCase();
  const matches = s => s.fullName.toLowerCase().includes(q) || s.admissionNo.toLowerCase().includes(q);
  const visibleGroups = q
    ? groups.map(g => ({ ...g, rows: g.rows.filter(matches) })).filter(g => g.rows.length > 0)
    : current === "ALL" ? groups : groups.filter(g => g.code === current);

  const billedDefault = DEFAULT_FEE[section];
  function summary(s) {
    const l = ledgers[s.id];
    if (!l) return { billed: null, paid: 0, balance: null, label: "No payment yet" };
    return { billed: l.totalBilled, paid: l.totalPaid, balance: l.balance, label: l.balance <= 0 ? "Fully paid" : l.totalPaid > 0 ? "Part paid" : "No payment yet" };
  }

  // Gathers everything the receipt needs
  function makeReceipt(student, payment) {
    return {
      receiptNo: payment.receiptNo, amount: payment.amount, method: payment.method,
      referenceNo: payment.referenceNo, date: payment.date, balanceBefore: payment.balanceBefore, note: payment.note,
      studentName: student.fullName, admissionNo: student.admissionNo,
      className: classNames[student.classId.replace(branchId + "_", "")] || "",
      session: period.session, term: period.term, branchId,
      cashierName: payment.recordedByName || "Cashier"
    };
  }

  // Records each time a copy is printed or saved
  async function logCopyUse(r, kind) {
    try {
      await addDoc(collection(db, "auditLogs"), {
        actorUid: uid, actorRole: "cashier", branchId, section, action: "receipt_reprinted",
        targetType: "receipt", targetId: r.receiptNo, reason: r.receiptNo + " (" + kind + ")", timestamp: serverTimestamp()
      });
    } catch { /* the receipt still works if the note cannot be saved */ }
  }

  async function pay(e) {
    e.preventDefault();
    setMsg("");
    const amount = Number(f.amount);
    if (!Number.isFinite(amount) || amount <= 0) return setMsg("Please type the amount paid.");
    if (f.method !== "Cash" && !f.referenceNo.trim()) return setMsg("Please type the reference number for " + f.method + ".");
    if (!window.confirm("Record " + naira(amount) + " (" + f.method + ") for " + selected.fullName + "?")) return;
    setBusy(true);
    const year = new Date().getFullYear();
    const student = selected;
    try {
      // One safe step: take the next receipt number and update the pupil's account together
      const result = await runTransaction(db, async tx => {
        const lRef = doc(db, "feeLedgers", ledgerId(period.session, period.term, student.id));
        const seqRef = doc(db, "receiptSequences", branchId + "_" + year);
        const schedRef = doc(db, "feeSchedules", scheduleId(branchId, period.session, period.term));

        const lSnap = await tx.get(lRef);
        const seqSnap = await tx.get(seqRef);
        const schedSnap = await tx.get(schedRef);

        let ledger;
        if (lSnap.exists()) {
          ledger = lSnap.data();
        } else {
          const items = schedSnap.exists() ? schedSnap.data().items : [{ name: "School fees", amount: billedDefault }];
          const billed = items.reduce((sum, i) => sum + i.amount, 0);
          ledger = {
            session: period.session, term: period.term, section, branchId, studentId: student.id,
            studentAuthUid: student.studentAuthUid || null,
            feeItems: items, totalBilled: billed, totalPaid: 0, balance: billed,
            resultCleared: false, payments: [], createdAt: serverTimestamp()
          };
        }

        const before = ledger.totalBilled - ledger.totalPaid;
        if (amount > before) throw new Error("too-much");

        const n = (seqSnap.exists() ? seqSnap.data().lastNumber : 0) + 1;
        const receiptNo = receiptNumber(branchId, year, n);
        const payment = {
          receiptNo, amount, method: f.method, referenceNo: f.referenceNo.trim(),
          date: f.date, recordedByUid: uid, recordedByName: profile.fullName,
          note: f.note.trim(), balanceBefore: before, recordedAt: new Date().toISOString()
        };
        const totalPaid = ledger.totalPaid + amount;
        const balance = ledger.totalBilled - totalPaid;

        tx.set(seqRef, { lastNumber: n });
        tx.set(lRef, {
          ...ledger, payments: [...ledger.payments, payment], totalPaid, balance,
          resultCleared: balance <= 0 ? true : ledger.resultCleared, updatedAt: serverTimestamp()
        });
        tx.set(doc(collection(db, "auditLogs")), {
          actorUid: uid, actorRole: "cashier", branchId, section, action: "payment_recorded",
          targetType: "feeLedger", targetId: lRef.id, reason: receiptNo + " " + naira(amount), timestamp: serverTimestamp()
        });
        return { payment, balance };
      });
      setMsg("Payment saved. Receipt number: " + result.payment.receiptNo + ". Balance now: " + naira(result.balance));
      setReceipt({ r: makeReceipt(student, result.payment), isCopy: false });
      setSelected(null);
      setHistory(null);
      setClearing(null);
      setF({ amount: "", method: "Cash", referenceNo: "", date: today(), note: "" });
      window.scrollTo(0, 0);
      await load();
    } catch (err) {
      if (err.message === "too-much") setMsg("That is more than the pupil owes. Please check the amount.");
      else setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  function closeClearance(changed) {
    setClearing(null);
    if (changed) {
      setMsg("Results updated.");
      load();
    }
  }

  const ghost = { color: "var(--ink)", borderColor: "var(--line)" };

  return (
    <>
      <Shell branchId={branchId} />
      <main className="wrap">
        {receipt && (
          <Receipt
            r={receipt.r}
            isCopy={receipt.isCopy}
            onUse={receipt.isCopy ? kind => logCopyUse(receipt.r, kind) : null}
            onClose={() => setReceipt(null)}
          />
        )}

        {clearing && (
          <Clearance
            student={clearing}
            ledger={ledgers[clearing.id]}
            period={period}
            branchId={branchId}
            section={section}
            uid={uid}
            onClose={closeClearance}
          />
        )}

        {selected && (
          <form className="card" onSubmit={pay}>
            <h2>Record a payment for {selected.fullName}</h2>
            <p>{selected.admissionNo} · {classNames[selected.classId.replace(branchId + "_", "")] || ""}</p>
            {(() => {
              const s = summary(selected);
              return <p>Billed: <b>{s.billed === null ? naira(billedDefault) + " (not yet opened)" : naira(s.billed)}</b> · Paid: <b>{naira(s.paid)}</b> · Balance: <b>{s.balance === null ? naira(billedDefault) : naira(s.balance)}</b></p>;
            })()}
            <div className="field"><label>Amount paid (₦)</label>
              <input required inputMode="numeric" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value.replace(/[^0-9]/g, "") })} /></div>
            <div className="field"><label>Payment method</label>
              <select value={f.method} onChange={set("method")}>{METHODS.map(m => <option key={m}>{m}</option>)}</select></div>
            {f.method !== "Cash" && (
              <div className="field"><label>Reference number</label>
                <input value={f.referenceNo} onChange={set("referenceNo")} /></div>
            )}
            <div className="field"><label>Date paid</label>
              <input type="date" required value={f.date} onChange={set("date")} /></div>
            <div className="field"><label>Note (optional)</label>
              <input value={f.note} onChange={set("note")} /></div>
            <div style={{ display: "flex", gap: 8 }}>
              <button disabled={busy}>{busy ? "Saving…" : "Save payment"}</button>
              <button type="button" className="ghost" style={ghost} disabled={busy} onClick={() => setSelected(null)}>Cancel</button>
            </div>
          </form>
        )}

        {history && (
          <div className="card">
            <h2>Receipts for {history.fullName}</h2>
            {(ledgers[history.id]?.payments || []).map(p => (
              <div key={p.receiptNo} style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0", flexWrap: "wrap" }}>
                <span style={{ flex: 1, minWidth: 220 }}><b>{p.receiptNo}</b><br /><small>{p.date} · {naira(p.amount)} · {p.method}</small></span>
                <button type="button" onClick={() => { setReceipt({ r: makeReceipt(history, p), isCopy: true }); window.scrollTo(0, 0); }}>View copy</button>
              </div>
            ))}
            <button type="button" className="ghost" style={ghost} onClick={() => setHistory(null)}>Close</button>
          </div>
        )}

        <Section title="Pay pupils" subtitle="Class by class" defaultOpen>
          {period && <p>{period.session} · {period.term}</p>}
          {msg && <p role="status">{msg}</p>}

          <div className="field"><label>Search by name or admission number (looks in every class)</label>
            <input value={search} onChange={e => setSearch(e.target.value)} /></div>

          {!q && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0" }}>
              {groups.map(g => (
                <button key={g.code} type="button" className={current === g.code ? "" : "ghost"}
                  style={current === g.code ? {} : ghost} onClick={() => setCurrent(g.code)}>{g.name} ({g.rows.length})</button>
              ))}
              <button type="button" className={current === "ALL" ? "" : "ghost"}
                style={current === "ALL" ? {} : ghost} onClick={() => setCurrent("ALL")}>All classes ({students.length})</button>
            </div>
          )}

          {students.length === 0 && <p>No pupils registered at this branch yet.</p>}
          {students.length > 0 && visibleGroups.length === 0 && <p>No pupils found.</p>}

          {visibleGroups.map(g => (
            <div key={g.code} style={{ margin: "12px 0" }}>
              <h3 style={{ margin: "0 0 6px" }}>{g.name} ({g.rows.length})</h3>
              {g.rows.map(s => {
                const x = summary(s);
                const l = ledgers[s.id];
                const hasPayments = (l?.payments || []).length > 0;
                return (
                  <div key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0", flexWrap: "wrap" }}>
                    <span style={{ flex: 1, minWidth: 220 }}>
                      <b>{s.admissionNo}</b> · {s.fullName}<br />
                      <small>{x.label}{x.balance !== null ? " · Paid " + naira(x.paid) + " · Balance " + naira(x.balance) : ""} · Results: {l && l.resultCleared ? "Released" : "Locked"}</small>
                    </span>
                    {hasPayments && (
                      <button type="button" className="ghost" style={ghost}
                        onClick={() => { setHistory(s); setSelected(null); setClearing(null); window.scrollTo(0, 0); }}>Receipts</button>
                    )}
                    <button type="button" className="ghost" style={ghost}
                      onClick={() => { setClearing(s); setSelected(null); setHistory(null); setMsg(""); window.scrollTo(0, 0); }}>Results</button>
                    <button type="button" disabled={x.balance !== null && x.balance <= 0}
                      onClick={() => { setSelected(s); setHistory(null); setClearing(null); setMsg(""); window.scrollTo(0, 0); }}>Pay</button>
                  </div>
                );
              })}
            </div>
          ))}
        </Section>

        <Section title="Fee report by class" subtitle="Debtors, part paid and fully paid, with printing">
          <FeeReport branchId={branchId} />
        </Section>

        <Section title="School fee for this term" subtitle="Set the amount for this branch">
          <FeeSchedule />
        </Section>
      </main>
    </>
  );
}
