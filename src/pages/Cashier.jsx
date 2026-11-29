import { useEffect, useState } from "react";
import { doc, runTransaction, collection, query, where, getDocs, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { Shell } from "../components";
import { classOptions } from "../branches";
import { DEFAULT_FEE, naira, scheduleId, ledgerId } from "../fees";
import FeeSchedule from "./FeeSchedule";
import Receipt from "./Receipt";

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
  const classNames = Object.fromEntries(classOptions(section));

  const [period, setPeriod] = useState(null);
  const [students, setStudents] = useState([]);
  const [ledgers, setLedgers] = useState({});
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState(null);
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
    rows.sort((a, b) => a.admissionNo.localeCompare(b.admissionNo));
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
          const items = schedSnap.exists() ?
