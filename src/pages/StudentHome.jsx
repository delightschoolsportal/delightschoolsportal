import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { Shell } from "../components";
import { classOptions } from "../branches";
import { naira, ledgerId } from "../fees";
import Receipt from "./Receipt";
import ReportCard from "./ReportCard";

function thumb(url) {
  return url.replace("/upload/", "/upload/f_auto,q_auto,w_200,h_200,c_fill,g_face/");
}

// The page for a pupil and their parent. It only ever shows this one pupil.
export default function StudentHome() {
  const { profile } = useAuth();
  const { branchId, section, studentId } = profile;
  const [student, setStudent] = useState(null);
  const [config, setConfig] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [showCard, setShowCard] = useState(false);
  const [msg, setMsg] = useState("");
  const [loaded, setLoaded] = useState(false);

  const classNames = Object.fromEntries(classOptions(section));

  useEffect(() => {
    async function load() {
      if (!studentId) return setMsg("This login is not linked to a pupil. Please contact the school office.");
      const cfgSnap = await getDoc(doc(db, "academicConfig", "active"));
      const sSnap = await getDoc(doc(db, "students", studentId));
      if (!sSnap.exists()) return setMsg("The pupil's record could not be found. Please contact the school office.");
      setStudent({ id: sSnap.id, ...sSnap.data() });
      if (cfgSnap.exists()) {
        setConfig(cfgSnap.data());
        try {
          const l = await getDoc(doc(db, "feeLedgers", ledgerId(cfgSnap.data().session, cfgSnap.data().term, studentId)));
          setLedger(l.exists() ? l.data() : null);
        } catch { setLedger(null); }
      }
    }
    load().catch(() => setMsg("Could not load the page. Check your internet and try again.")).finally(() => setLoaded(true));
  }, []);

  function makeReceipt(p) {
    return {
      receiptNo: p.receiptNo, amount: p.amount, method: p.method, referenceNo: p.referenceNo,
      date: p.date, balanceBefore: p.balanceBefore, note: p.note,
      studentName: student.fullName, admissionNo: student.admissionNo,
      className: classNames[student.classId.replace(branchId + "_", "")] || "",
      session: config.session, term: config.term, branchId, cashierName: p.recordedByName || "Cashier"
    };
  }

  if (showCard && student && config) {
    return (
      <>
        <Shell branchId={branchId} />
        <main className="wrap"><ReportCard student={student} config={config} onClose={() => setShowCard(false)} requireClearance /></main>
      </>
    );
  }

  return (
    <>
      <Shell branchId={branchId} />
      <main className="wrap">
        {receipt && <Receipt r={receipt} isCopy={true} onUse={null} onClose={() => setReceipt(null)} />}

        {!loaded && <p>Loading…</p>}
        {msg && <div className="card"><p className="err">{msg}</p></div>}

        {student && (
          <div className="card" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
            {student.passportUrl
              ? <img src={thumb(student.passportUrl)} alt="" style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 8 }} />
              : <div style={{ width: 84, height: 84, background: "var(--soft)", borderRadius: 8 }} />}
            <div>
              <h2 style={{ margin: "0 0 4px" }}>{student.fullName}</h2>
              <div>{student.admissionNo}</div>
              <div>{classNames[student.classId.replace(branchId + "_", "")] || student.classId}</div>
            </div>
          </div>
        )}

        {student && config && (
          <div className="card">
            <h2>Fees · {config.session} · {config.term}</h2>
            {!ledger && <p>No payment has been recorded for this term yet.</p>}
            {ledger && (
              <>
                <p>Billed: <b>{naira(ledger.totalBilled)}</b> · Paid: <b>{naira(ledger.totalPaid)}</b> · Balance: <b>{naira(ledger.balance)}</b></p>
                <p>Report card: <b>{ledger.resultCleared ? "Released" : "Locked until the fees are cleared"}</b></p>
                {(ledger.payments || []).length > 0 && <h3>Receipts</h3>}
                {(ledger.payments || []).map(p => (
                  <div key={p.receiptNo} style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0", flexWrap: "wrap" }}>
                    <span style={{ flex: 1, minWidth: 200 }}><b>{p.receiptNo}</b><br /><small>{p.date} · {naira(p.amount)} · {p.method}</small></span>
                    <button type="button" onClick={() => { setReceipt(makeReceipt(p)); window.scrollTo(0, 0); }}>View receipt</button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {student && config && (
          <div className="card">
            <h2>Report card</h2>
            <p>Your report card can be printed once it has been approved and the fees are cleared.</p>
            <button type="button" onClick={() => setShowCard(true)}>Open report card</button>
          </div>
        )}
      </main>
    </>
  );
}
