import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { getDocs, collection, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import ReportCardView from "./ReportCardView";

// Prints every approved report card in the class, one A4 page each. Fees do not matter here:
// the Headteacher or Principal prints, and the school decides whether to hold the printed copies.
export default function PrintReadyCards({ students, classCode, config }) {
  const { profile } = useAuth();
  const { branchId } = profile;
  const [cards, setCards] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function prepare() {
    setMsg("");
    if (!config || students.length === 0) return setMsg("There is nothing to print yet.");
    setBusy(true);
    try {
      const classId = branchId + "_" + classCode;
      const scSnap = await getDocs(query(collection(db, "scores"),
        where("branchId", "==", branchId), where("session", "==", config.session), where("term", "==", config.term), where("classId", "==", classId)));
      const smSnap = await getDocs(query(collection(db, "studentTermSummaries"),
        where("branchId", "==", branchId), where("session", "==", config.session), where("term", "==", config.term), where("classId", "==", classId)));

      const scoreMap = {};
      scSnap.docs.forEach(d => {
        const s = d.data();
        if (!scoreMap[s.studentId]) scoreMap[s.studentId] = {};
        scoreMap[s.studentId][s.subjectId] = s;
      });
      const sumMap = {};
      smSnap.docs.forEach(d => { sumMap[d.data().studentId] = d.data(); });

      const ready = [];
      const skipped = [];
      students.forEach(s => {
        const summary = sumMap[s.id] || null;
        if (summary && summary.approvedByHead === true) ready.push({ student: s, scores: scoreMap[s.id] || {}, summary });
        else skipped.push(s.fullName + " (not approved)");
      });

      if (ready.length === 0) {
        setMsg("No report card is ready. Approve the results first." + (skipped.length ? " Not approved: " + skipped.join(", ") + "." : ""));
      } else {
        let text = "Print " + ready.length + " report card(s), one page each?";
        if (skipped.length > 0) text += "\n\nNot approved yet, so skipped:\n" + skipped.join("\n");
        if (window.confirm(text)) setCards(ready);
      }
    } catch (err) {
      setMsg("Could not prepare the report cards (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  // When the cards are on the page: wait for pictures, fit each card to one page, then print
  useEffect(() => {
    if (!cards) return;
    let cancelled = false;
    const done = () => { window.removeEventListener("afterprint", done); setCards(null); };
    async function go() {
      const area = document.getElementById("cards-print-area");
      const imgs = Array.from(area.querySelectorAll("img"));
      await Promise.all(imgs.map(i => (i.complete ? null : new Promise(r => { i.onload = r; i.onerror = r; }))));
      area.querySelectorAll(".rc-sheet").forEach(el => {
        el.style.zoom = "1";
        el.style.zoom = String(Math.min(1, 1090 / el.offsetHeight));
      });
      if (cancelled) return;
      window.addEventListener("afterprint", done);
      window.print();
    }
    const t = setTimeout(go, 500);
    return () => { cancelled = true; clearTimeout(t); };
  }, [cards]);

  const printArea = cards && createPortal(
    <div id="cards-print-area">
      {cards.map(c => (
        <div key={c.student.id} className="rc-sheet" style={{ width: 794 }}>
          <ReportCardView student={c.student} config={config} scores={c.scores} summary={c.summary} />
        </div>
      ))}
    </div>,
    document.body
  );

  return (
    <div style={{ margin: "8px 0" }}>
      <style>{`
        #cards-print-area {
          position: absolute;
          left: -10000px;
          top: 0;
          width: 794px;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        @page { size: A4; margin: 0; }
        @media print {
          #root { display: none !important; }
          #cards-print-area { position: static; width: auto; }
          .rc-sheet { break-after: page; }
          .rc-sheet > div { border: none !important; }
        }
      `}</style>
      {printArea}
      <button type="button" disabled={busy} onClick={prepare}>{busy ? "Preparing…" : "Print all approved report cards"}</button>
      {msg && <p role="status" className="err">{msg}</p>}
    </div>
  );
}
