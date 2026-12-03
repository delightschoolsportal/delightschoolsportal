import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { doc, getDoc, getDocs, collection, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { BRANCHES, classOptions } from "../branches";
import { BranchBadge } from "../components";
import { DEFAULT_FEE, naira, scheduleId, ledgerId } from "../fees";

const LISTS = [
  { key: "none", title: "Debtors (not paid yet)" },
  { key: "part", title: "Part paid" },
  { key: "paid", title: "Fully paid" }
];

// branchId: fixed branch. switchable: lets the Director choose any branch.
export default function FeeReport({ branchId: fixed, switchable }) {
  const [branch, setBranch] = useState(fixed || "PRI_MAIN");
  const branchId = switchable ? branch : fixed;
  const section = BRANCHES[branchId].section;
  const isPrimary = section === "primary";
  const classes = classOptions(section);
  const classNames = Object.fromEntries(classes);

  const [config, setConfig] = useState(null);
  const [pupils, setPupils] = useState(null);
  const [current, setCurrent] = useState("ALL");
  const [printing, setPrinting] = useState(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setPupils(null);
    setCurrent("ALL");
    setMsg("");
    async function load() {
      const cfgSnap = await getDoc(doc(db, "academicConfig", "active"));
      if (!cfgSnap.exists()) return setMsg("The Director has not set the current session and term yet.");
      const cfg = cfgSnap.data();
      setConfig(cfg);

      // This branch's fee for the term (the Cashier's setting, or the default)
      const sched = await getDoc(doc(db, "feeSchedules", scheduleId(branchId, cfg.session, cfg.term)));
      const fee = sched.exists() ? sched.data().items.reduce((t, i) => t + i.amount, 0) : DEFAULT_FEE[section];

      const sSnap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId)));
      const list = sSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.status === "active");

      const lSnap = await getDocs(query(
        collection(db, "feeLedgers"),
        where("branchId", "==", branchId), where("session", "==", cfg.session), where("term", "==", cfg.term)
      ));
      const ledgers = {};
      lSnap.docs.forEach(d => { ledgers[d.data().studentId] = d.data(); });

      setPupils(list.map(s => {
        const l = ledgers[s.id];
        const billed = l ? l.totalBilled : fee;
        const paid = l ? l.totalPaid : 0;
        const balance = billed - paid;
        return {
          id: s.id, name: s.fullName, no: s.admissionNo, classCode: s.classId.replace(branchId + "_", ""),
          phone: s.guardianPhone, billed, paid, balance,
          released: l ? l.resultCleared === true : false,
          status: balance <= 0 ? "paid" : paid > 0 ? "part" : "none"
        };
      }));
    }
    load().catch(() => setMsg("Could not load the fee report."));
  }, [branchId]);

  const byName = (a, b) => a.name.localeCompare(b.name);

  // One group per class that has pupils, in class order
  const groups = pupils
    ? classes.map(([code, name]) => ({ code, name, rows: pupils.filter(p => p.classCode === code).sort(byName) }))
        .filter(g => g.rows.length > 0)
    : [];

  const count = (rows, status) => rows.filter(r => r.status === status).length;
  const owed = rows => rows.reduce((t, r) => t + Math.max(0, r.balance), 0);

  const view = current === "ALL" ? null : groups.find(g => g.code === current);

  function startPrint(statusKey) {
    const list = LISTS.find(l => l.key === statusKey);
    const use = current === "ALL" ? groups : groups.filter(g => g.code === current);
    const out = use
      .map(g => ({ ...g, rows: g.rows.filter(r => r.status === statusKey) }))
      .filter(g => g.rows.length > 0);
    if (out.length === 0) return setMsg("There is nothing to print in that list.");
    setMsg("");
    setPrinting({ title: list.title + " · " + (current === "ALL" ? "all classes" : classNames[current]), groups: out });
    const done = () => { setPrinting(null); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    setTimeout(() => window.print(), 400);
  }

  const logo = "./" + (isPrimary ? "logo-primary.png" : "logo-secondary.png");
  const cell = { border: "1px solid #888", padding: "3px 5px", fontSize: 12, textAlign: "left" };
  const numc = { ...cell, textAlign: "right" };

  const printArea = printing && createPortal(
    <div id="fee-print-area">
      <div style={{ textAlign: "center", marginBottom: 10 }}>
        <img src={logo} alt="" style={{ height: 56, objectFit: "contain" }} onError={e => { e.currentTarget.style.display = "none"; }} />
        <div style={{ fontSize: 20, fontWeight: 700 }}>{isPrimary ? "Delight Academy" : "Delight Secondary"}</div>
        <div style={{ margin: "4px 0" }}><BranchBadge branchId={branchId} /></div>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{printing.title}</div>
        <div style={{ fontSize: 11 }}>
          {config ? config.session + " · " + config.term + " · " : ""}Printed {new Date().toLocaleDateString("en-GB")}
        </div>
      </div>
      {printing.groups.map((g, gi) => (
        <div key={g.code} style={{ breakBefore: gi > 0 ? "page" : "auto", marginBottom: 14 }}>
          <div style={{ fontWeight: 700, fontSize: 14, margin: "6px 0" }}>{g.name} ({g.rows.length})</div>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={cell}>S/N</th><th style={cell}>Admission no.</th><th style={cell}>Name</th>
                <th style={numc}>Billed</th><th style={numc}>Paid</th><th style={numc}>Balance</th><th style={cell}>Guardian phone</th>
              </tr>
            </thead>
            <tbody>
              {g.rows.map((r, i) => (
                <tr key={r.id} style={{ breakInside: "avoid" }}>
                  <td style={cell}>{i + 1}</td><td style={cell}>{r.no}</td><td style={cell}>{r.name}</td>
                  <td style={numc}>{naira(r.billed)}</td><td style={numc}>{naira(r.paid)}</td>
                  <td style={numc}>{naira(Math.max(0, r.balance))}</td><td style={cell}>{r.phone}</td>
                </tr>
              ))}
              <tr>
                <td style={cell} colSpan={3}><b>Total</b></td>
                <td style={numc}><b>{naira(g.rows.reduce((t, r) => t + r.billed, 0))}</b></td>
                <td style={numc}><b>{naira(g.rows.reduce((t, r) => t + r.paid, 0))}</b></td>
                <td style={numc}><b>{naira(owed(g.rows))}</b></td><td style={cell}></td>
              </tr>
            </tbody>
          </table>
        </div>
      ))}
      <div style={{ fontSize: 12, marginTop: 8 }}>
        Total: {printing.groups.reduce((n, g) => n + g.rows.length, 0)} pupil(s) · Owed: {naira(owed(printing.groups.flatMap(g => g.rows)))}
      </div>
    </div>,
    document.body
  );

  const tcell = { padding: "5px 8px", borderBottom: "1px solid var(--line)", textAlign: "left", whiteSpace: "nowrap" };
  const tnum = { ...tcell, textAlign: "right" };
  const allRows = pupils || [];

  return (
    <div className="card">
      <style>{`
        #fee-print-area { display: none; }
        @page { size: A4; margin: 0; }
        @media print {
          #root { display: none !important; }
          #fee-print-area { display: block; padding: 12mm; background: #fff; color: #111; font-family: Arial, sans-serif; }
        }
      `}</style>
      {printArea}

      <h2>Fee report by class</h2>
      {config && <p>{config.session} · {config.term}</p>}

      {switchable && (
        <div className="field"><label>Branch</label>
          <select value={branch} onChange={e => setBranch(e.target.value)}>
            {Object.entries(BRANCHES).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
          </select></div>
      )}

      {msg && <p role="status" className="err">{msg}</p>}
      {pupils === null && !msg && <p>Loading…</p>}

      {pupils !== null && (
        <>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0" }}>
            <button type="button" className={current === "ALL" ? "" : "ghost"}
              style={current === "ALL" ? {} : { color: "var(--ink)", borderColor: "var(--line)" }}
              onClick={() => setCurrent("ALL")}>All classes</button>
            {groups.map(g => (
              <button key={g.code} type="button" className={current === g.code ? "" : "ghost"}
                style={current === g.code ? {} : { color: "var(--ink)", borderColor: "var(--line)" }}
                onClick={() => setCurrent(g.code)}>{g.name}</button>
            ))}
          </div>

          <div className="card" style={{ background: "var(--soft)" }}>
            <b>Print / Save as PDF</b> ({current === "ALL" ? "every class, one class per page" : classNames[current]})
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              {LISTS.map(l => <button key={l.key} type="button" onClick={() => startPrint(l.key)}>Print: {l.title}</button>)}
            </div>
          </div>

          {current === "ALL" && (
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    <th style={tcell}>Class</th><th style={tnum}>Pupils</th><th style={tnum}>Debtors</th>
                    <th style={tnum}>Part paid</th><th style={tnum}>Fully paid</th><th style={tnum}>Still owed</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map(g => (
                    <tr key={g.code}>
                      <td style={tcell}><a href="#/" onClick={e => { e.preventDefault(); setCurrent(g.code); }}>{g.name}</a></td>
                      <td style={tnum}>{g.rows.length}</td><td style={tnum}>{count(g.rows, "none")}</td>
                      <td style={tnum}>{count(g.rows, "part")}</td><td style={tnum}>{count(g.rows, "paid")}</td>
                      <td style={tnum}><b>{naira(owed(g.rows))}</b></td>
                    </tr>
                  ))}
                  <tr>
                    <td style={tcell}><b>Whole branch</b></td>
                    <td style={tnum}><b>{allRows.length}</b></td><td style={tnum}><b>{count(allRows, "none")}</b></td>
                    <td style={tnum}><b>{count(allRows, "part")}</b></td><td style={tnum}><b>{count(allRows, "paid")}</b></td>
                    <td style={tnum}><b>{naira(owed(allRows))}</b></td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {view && LISTS.map(l => {
            const rows = view.rows.filter(r => r.status === l.key);
            return (
              <div key={l.key} style={{ margin: "16px 0" }}>
                <h3 style={{ margin: "0 0 6px" }}>{l.title} ({rows.length}){l.key !== "paid" && rows.length > 0 ? " · owes " + naira(owed(rows)) : ""}</h3>
                {rows.length === 0 && <p style={{ margin: 0 }}>No one.</p>}
                {rows.length > 0 && (
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ borderCollapse: "collapse", width: "100%" }}>
                      <thead>
                        <tr>
                          <th style={tcell}>Name</th><th style={tcell}>Admission no.</th>
                          <th style={tnum}>Billed</th><th style={tnum}>Paid</th><th style={tnum}>Balance</th>
                          <th style={tcell}>Results</th><th style={tcell}>Guardian phone</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(r => (
                          <tr key={r.id}>
                            <td style={tcell}>{r.name}</td><td style={tcell}>{r.no}</td>
                            <td style={tnum}>{naira(r.billed)}</td><td style={tnum}>{naira(r.paid)}</td>
                            <td style={tnum}><b>{naira(Math.max(0, r.balance))}</b></td>
                            <td style={tcell}>{r.released ? "Released" : "Locked"}</td><td style={tcell}>{r.phone}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
