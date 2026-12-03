import { useEffect, useState } from "react";
import { collection, getCountFromServer, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { BRANCHES, ROLE_TITLES, classOptions } from "../branches";
import { DEFAULT_FEE, naira, scheduleId } from "../fees";

// What each kind of record means, in plain words
const ACTIONS = {
  student_registered: "Registered a pupil",
  student_edited: "Edited a pupil's details",
  student_edited_with_photo: "Edited a pupil's details and photo",
  student_archived: "Archived a pupil",
  student_promoted: "Moved a pupil to another class",
  student_graduated: "Graduated a pupil",
  student_admitted_from_primary: "Admitted a Primary graduate",
  student_login_created: "Created a pupil/parent login",
  staff_created: "Created a staff account",
  staff_deactivated: "Deactivated a staff account",
  staff_reactivated: "Reactivated a staff account",
  payment_recorded: "Recorded a payment",
  receipt_reprinted: "Reprinted a receipt",
  result_clearance_changed: "Released or locked a pupil's result",
  result_approved: "Approved a result",
  result_unapproved: "Reopened a result",
  positions_updated: "Updated class positions",
  scores_locked: "Locked score entry",
  scores_unlocked: "Unlocked score entry",
  score_settings_changed: "Changed the score settings",
  term_set: "Set the session and term",
  fee_set: "Set the school fee"
};

const when = ts => (ts && ts.toDate ? ts.toDate().toLocaleString("en-GB") : "");

export default function DirectorOverview() {
  const [config, setConfig] = useState(null);
  const [summary, setSummary] = useState([]);
  const [users, setUsers] = useState({});
  const [logs, setLogs] = useState([]);
  const [logBranch, setLogBranch] = useState("all");
  const [logSearch, setLogSearch] = useState("");
  const [debtBranch, setDebtBranch] = useState("PRI_MAIN");
  const [debtors, setDebtors] = useState(null);
  const [fees, setFees] = useState({});
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);

  const branchIds = Object.keys(BRANCHES);

  async function loadSummary() {
    const cfgSnap = await getDoc(doc(db, "academicConfig", "active"));
    if (!cfgSnap.exists()) { setMsg("Please set the current session and term first."); return; }
    const cfg = cfgSnap.data();
    setConfig(cfg);

    // Fee amount for each branch this term (the Cashier's setting, or the default)
    const feeMap = {};
    for (const id of branchIds) {
      const s = await getDoc(doc(db, "feeSchedules", scheduleId(id, cfg.session, cfg.term)));
      feeMap[id] = s.exists() ? s.data().items.reduce((t, i) => t + i.amount, 0) : DEFAULT_FEE[BRANCHES[id].section];
    }
    setFees(feeMap);

    const counts = await Promise.all(branchIds.map(id =>
      getCountFromServer(query(collection(db, "students"), where("branchId", "==", id), where("status", "==", "active")))
    ));
    const ledgerSnap = await getDocs(query(collection(db, "feeLedgers"), where("session", "==", cfg.session), where("term", "==", cfg.term)));
    const perBranch = {};
    branchIds.forEach(id => { perBranch[id] = { opened: 0, billed: 0, paid: 0 }; });
    ledgerSnap.docs.forEach(d => {
      const l = d.data();
      if (perBranch[l.branchId]) {
        perBranch[l.branchId].opened += 1;
        perBranch[l.branchId].billed += l.totalBilled;
        perBranch[l.branchId].paid += l.totalPaid;
      }
    });
    setSummary(branchIds.map((id, i) => {
      const pupils = counts[i].data().count;
      const p = perBranch[id];
      const notStarted = Math.max(0, pupils - p.opened);
      const expected = p.billed + notStarted * feeMap[id];
      return { id, pupils, notStarted, expected, collected: p.paid, owed: expected - p.paid };
    }));
  }

  async function loadLogs() {
    const u = await getDocs(collection(db, "users"));
    const map = {};
    u.docs.forEach(d => { map[d.id] = d.data(); });
    setUsers(map);
    const snap = await getDocs(query(collection(db, "auditLogs"), orderBy("timestamp", "desc"), limit(300)));
    setLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }

  useEffect(() => {
    Promise.all([loadSummary(), loadLogs()])
      .catch(() => setMsg("Could not load everything. Check your internet and refresh."))
      .finally(() => setLoading(false));
  }, []);

  // Pupils who still owe, for the chosen branch
  useEffect(() => {
    if (!config || !fees[debtBranch] && fees[debtBranch] !== 0) return;
    setDebtors(null);
    async function loadDebtors() {
      const classNames = Object.fromEntries(classOptions(BRANCHES[debtBranch].section));
      const sSnap = await getDocs(query(collection(db, "students"), where("branchId", "==", debtBranch)));
      const pupils = sSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.status === "active");
      const lSnap = await getDocs(query(
        collection(db, "feeLedgers"),
        where("branchId", "==", debtBranch), where("session", "==", config.session), where("term", "==", config.term)
      ));
      const ledgers = {};
      lSnap.docs.forEach(d => { ledgers[d.data().studentId] = d.data(); });
      const rows = pupils.map(s => {
        const l = ledgers[s.id];
        const billed = l ? l.totalBilled : fees[debtBranch];
        const paid = l ? l.totalPaid : 0;
        return {
          id: s.id, name: s.fullName, no: s.admissionNo,
          className: classNames[s.classId.replace(debtBranch + "_", "")] || "",
          billed, paid, balance: billed - paid, cleared: l ? l.resultCleared : false, phone: s.guardianPhone
        };
      }).filter(r => r.balance > 0).sort((a, b) => b.balance - a.balance);
      setDebtors(rows);
    }
    loadDebtors().catch(() => setMsg("Could not load the debtors list."));
  }, [debtBranch, config, fees]);

  const total = summary.reduce((t, r) => ({
    pupils: t.pupils + r.pupils, expected: t.expected + r.expected, collected: t.collected + r.collected, owed: t.owed + r.owed
  }), { pupils: 0, expected: 0, collected: 0, owed: 0 });

  const shownLogs = logs.filter(l => {
    if (logBranch !== "all" && l.branchId !== logBranch) return false;
    if (!logSearch.trim()) return true;
    const who = users[l.actorUid] ? users[l.actorUid].fullName : "";
    const text = (who + " " + (ACTIONS[l.action] || l.action) + " " + (l.reason || "")).toLowerCase();
    return text.includes(logSearch.trim().toLowerCase());
  });

  const cell = { padding: "5px 8px", borderBottom: "1px solid var(--line)", textAlign: "left", whiteSpace: "nowrap" };
  const num = { ...cell, textAlign: "right" };

  return (
    <>
      <div className="card">
        <h2>Money by branch</h2>
        {config && <p>{config.session} · {config.term}. "Expected" counts pupils who have not paid yet at their branch's fee.</p>}
        {loading && <p>Loading…</p>}
        {msg && <p role="status" className="err">{msg}</p>}
        {summary.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  <th style={cell}>Branch</th><th style={num}>Pupils</th><th style={num}>No payment yet</th>
                  <th style={num}>Expected</th><th style={num}>Collected</th><th style={num}>Still owed</th>
                </tr>
              </thead>
              <tbody>
                {summary.map(r => (
                  <tr key={r.id}>
                    <td style={cell}>{BRANCHES[r.id].name}</td>
                    <td style={num}>{r.pupils}</td><td style={num}>{r.notStarted}</td>
                    <td style={num}>{naira(r.expected)}</td><td style={num}>{naira(r.collected)}</td><td style={num}><b>{naira(r.owed)}</b></td>
                  </tr>
                ))}
                <tr>
                  <td style={cell}><b>Whole school</b></td>
                  <td style={num}><b>{total.pupils}</b></td><td style={num}></td>
                  <td style={num}><b>{naira(total.expected)}</b></td><td style={num}><b>{naira(total.collected)}</b></td><td style={num}><b>{naira(total.owed)}</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Debtors</h2>
        <div className="field"><label>Branch</label>
          <select value={debtBranch} onChange={e => setDebtBranch(e.target.value)}>
            {branchIds.map(id => <option key={id} value={id}>{BRANCHES[id].name}</option>)}
          </select></div>
        {debtors === null && <p>Loading…</p>}
        {debtors && debtors.length === 0 && <p>No one owes anything at this branch.</p>}
        {debtors && debtors.length > 0 && (
          <>
            <p><b>{debtors.length}</b> owing · total <b>{naira(debtors.reduce((t, r) => t + r.balance, 0))}</b></p>
            <div style={{ overflowX: "auto", maxHeight: 420, overflowY: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    <th style={cell}>Name</th><th style={cell}>Class</th><th style={cell}>Admission no.</th>
                    <th style={num}>Billed</th><th style={num}>Paid</th><th style={num}>Owes</th><th style={cell}>Guardian phone</th>
                  </tr>
                </thead>
                <tbody>
                  {debtors.map(r => (
                    <tr key={r.id}>
                      <td style={cell}>{r.name}</td><td style={cell}>{r.className}</td><td style={cell}>{r.no}</td>
                      <td style={num}>{naira(r.billed)}</td><td style={num}>{naira(r.paid)}</td><td style={num}><b>{naira(r.balance)}</b></td>
                      <td style={cell}>{r.phone}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h2>Recent activity</h2>
        <p>The latest {logs.length} recorded actions.</p>
        <div className="field"><label>Branch</label>
          <select value={logBranch} onChange={e => setLogBranch(e.target.value)}>
            <option value="all">All branches</option>
            {branchIds.map(id => <option key={id} value={id}>{BRANCHES[id].name}</option>)}
          </select></div>
        <div className="field"><label>Search (a name, or part of the details)</label>
          <input value={logSearch} onChange={e => setLogSearch(e.target.value)} /></div>
        {shownLogs.length === 0 && <p>Nothing to show.</p>}
        <div style={{ maxHeight: 460, overflowY: "auto" }}>
          {shownLogs.map(l => {
            const u = users[l.actorUid];
            return (
              <div key={l.id} style={{ borderBottom: "1px solid var(--line)", padding: "8px 0" }}>
                <div><b>{ACTIONS[l.action] || l.action}</b></div>
                <small>
                  {u ? u.fullName + " (" + (ROLE_TITLES[u.role] || u.role) + ")" : "Unknown user"}
                  {" · "}{BRANCHES[l.branchId] ? BRANCHES[l.branchId].name : "All branches"}
                  {" · "}{when(l.timestamp)}
                </small>
                {l.reason && <div style={{ fontSize: 13 }}>{l.reason}</div>}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
