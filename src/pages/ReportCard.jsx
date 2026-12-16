import { useEffect, useRef, useState } from "react";
import html2canvas from "html2canvas";
import { doc, getDoc, getDocs, collection, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { ledgerId } from "../fees";
import ReportCardView from "./ReportCardView";

function getPositionDisplay(branchId, summary) {
  const rawPosition = summary?.position;
  const numericPosition = Number(rawPosition);
  const hasPosition = rawPosition !== undefined && rawPosition !== null && rawPosition !== "";

  if (branchId === "PRI_BAK") {
    if (hasPosition && !Number.isNaN(numericPosition) && numericPosition <= 3) {
      return { showPosition: true, position: rawPosition, showGradeOnly: false };
    }
    return { showPosition: false, position: null, showGradeOnly: true };
  }

  return { showPosition: hasPosition, position: rawPosition, showGradeOnly: false };
}

// student = the pupil (with id). config = { session, term }. onClose() closes the card.
export default function ReportCard({ student, config, onClose, requireClearance = false }) {
  const { profile } = useAuth();
  const { branchId } = profile;
  const area = useRef(null);
  const [scores, setScores] = useState({});
  const [summary, setSummary] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    async function load() {
      const sc = await getDocs(query(
        collection(db, "scores"),
        where("branchId", "==", branchId), where("session", "==", config.session), where("term", "==", config.term), where("studentId", "==", student.id)
      ));
      const map = {};
      sc.docs.forEach(d => { map[d.data().subjectId] = d.data(); });
      setScores(map);

      const sm = await getDocs(query(
        collection(db, "studentTermSummaries"),
        where("branchId", "==", branchId), where("session", "==", config.session), where("term", "==", config.term), where("studentId", "==", student.id)
      ));
      setSummary(sm.docs.length ? sm.docs[0].data() : null);

      try {
        const l = await getDoc(doc(db, "feeLedgers", ledgerId(config.session, config.term, student.id)));
        setLedger(l.exists() ? l.data() : null);
      } catch { setLedger(null); }
      setReady(true);
    }
    load().catch(() => { setMsg("Could not load the report card."); setReady(true); });
  }, []);

  const approved = !!(summary && summary.approvedByHead === true);
  const cleared = !!(ledger && ledger.resultCleared === true);
  const canPrint = approved && (!requireClearance || cleared);
  const positionRule = getPositionDisplay(branchId, summary);

  // Shrinks the card a little if needed so it always fits one A4 page, then prints
  function printIt() {
    const el = area.current;
    el.style.setProperty("--fit", "1");
    const fit = Math.min(1, 1090 / el.offsetHeight);
    el.style.setProperty("--fit", String(fit));
    window.print();
  }

  async function savePicture() {
    setMsg("Preparing picture…");
    try {
      const canvas = await html2canvas(area.current, { scale: 2, backgroundColor: "#ffffff" });
      canvas.toBlob(blob => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "report-card-" + student.admissionNo.replace(/\//g, "-") + ".png";
        link.click();
        URL.revokeObjectURL(link.href);
        setMsg("");
      }, "image/png");
    } catch {
      setMsg("Could not make the picture. Use Print / Save as PDF instead.");
    }
  }

  return (
    <div className="card">
      <style>{`
        @page { size: A4; margin: 0; }
        @media print {
          body * { visibility: hidden; }
          #report-area, #report-area * { visibility: visible; }
          #report-area { position: absolute; left: 0; top: 0; width: 794px; zoom: var(--fit, 1); }
          #report-area > div { border: none !important; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="no-print">
        {!ready && <p>Loading…</p>}
        {ready && !approved && <p className="err">This result has not been approved yet, so it cannot be printed.</p>}
        {ready && approved && requireClearance && !cleared && <p className="err">The school fees are not cleared, so this result is locked. The Cashier can release it.</p>}
        {ready && canPrint && <p>Approved and cleared. Ready to print. If a line of web address shows at the bottom of the page, untick "Headers and footers" in the print window.</p>}
      </div>

      <div style={{ overflowX: "auto" }}>
        <div id="report-area" ref={area} style={{ width: 794 }}>
          <ReportCardView
            student={student}
            config={config}
            scores={scores}
            summary={summary}
            positionRule={positionRule}
          />
        </div>
      </div>

      <div className="no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <button disabled={!canPrint} onClick={printIt}>Print / Save as PDF</button>
        <button disabled={!canPrint} onClick={savePicture}>Save as picture</button>
        <button className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={onClose}>Close</button>
      </div>
      {msg && <p className="no-print" role="status">{msg}</p>}
    </div>
  );
     }
