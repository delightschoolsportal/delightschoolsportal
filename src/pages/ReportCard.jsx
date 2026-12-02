import { useEffect, useRef, useState } from "react";
import html2canvas from "html2canvas";
import { doc, getDoc, getDocs, collection, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { BranchBadge } from "../components";
import { BRANCHES, GRADES, classOptions } from "../branches";
import { SUBJECTS, subjectsForClass } from "../subjects";
import { AFFECTIVE, PSYCHOMOTOR, RATINGS } from "../traits";
import { ledgerId } from "../fees";
import { componentsFor, gradeOf } from "../grading";

function thumb(url) {
  return url.replace("/upload/", "/upload/f_auto,q_auto,w_200,h_200,c_fill,g_face/");
}

// student = the pupil (with id). config = { session, term }. onClose() closes the card.
export default function ReportCard({ student, config, onClose }) {
  const { profile } = useAuth();
  const { branchId } = profile;
  const area = useRef(null);
  const [scores, setScores] = useState({});
  const [summary, setSummary] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [ready, setReady] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  const [msg, setMsg] = useState("");

  const section = BRANCHES[student.branchId].section;
  const isPrimary = section === "primary";
  const school = isPrimary ? "Delight Academy" : "Delight Secondary";
  const logo = "./" + (isPrimary ? "logo-primary.png" : "logo-secondary.png");
  const classCode = student.classId.replace(student.branchId + "_", "");
  const className = Object.fromEntries(classOptions(section))[classCode] || classCode;
  const parts = componentsFor(config, section);
  const subjects = subjectsForClass(classCode);
  const ratingName = Object.fromEntries(RATINGS);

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
  const canPrint = approved && cleared;

  const withScores = subjects.filter(([code]) => scores[code]);
  const grandTotal = withScores.reduce((sum, [code]) => sum + scores[code].total, 0);
  const average = withScores.length ? Math.round((grandTotal / withScores.length) * 10) / 10 : 0;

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

  const cell = { border: "1px solid #999", padding: "4px 6px", fontSize: 13, textAlign: "center" };
  const left = { ...cell, textAlign: "left" };
  const head = { ...cell, background: "#eee", fontWeight: 700 };

  return (
    <div className="card">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #report-area, #report-area * { visibility: visible; }
          #report-area { position: absolute; left: 0; top: 0; width: 100%; border: none !important; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="no-print">
        {!ready && <p>Loading…</p>}
        {ready && !approved && <p className="err">This result has not been approved yet, so it cannot be printed.</p>}
        {ready && approved && !cleared && <p className="err">The school fees are not cleared, so this result is locked. The Cashier can release it.</p>}
        {ready && canPrint && <p>Approved and cleared. Ready to print.</p>}
      </div>

      <div id="report-area" ref={area} style={{ background: "#fff", color: "#111", padding: 18, border: "1px solid var(--line)", borderRadius: 8 }}>
        <div style={{ textAlign: "center" }}>
          {logoOk && <img src={logo} alt="" onError={() => setLogoOk(false)} style={{ height: 70, objectFit: "contain" }} />}
          <h2 style={{ margin: "4px 0 0" }}>{school}</h2>
          <div style={{ fontSize: 13 }}>Centre for Academic Excellence</div>
          <div style={{ margin: "6px 0" }}><BranchBadge branchId={student.branchId} /></div>
          <h3 style={{ margin: "6px 0" }}>TERMINAL REPORT CARD · {config.session} · {config.term}</h3>
        </div>

        <div style={{ display: "flex", gap: 14, alignItems: "center", margin: "10px 0", flexWrap: "wrap" }}>
          {student.passportUrl
            ? <img src={thumb(student.passportUrl)} alt="" crossOrigin="anonymous" style={{ width: 90, height: 90, objectFit: "cover", borderRadius: 6 }} />
            : <div style={{ width: 90, height: 90, background: "#eee", borderRadius: 6 }} />}
          <div style={{ flex: 1, minWidth: 220, fontSize: 14 }}>
            <div><b>Name:</b> {student.fullName}</div>
            <div><b>Admission number:</b> {student.admissionNo}</div>
            <div><b>Class:</b> {className} · <b>Gender:</b> {student.gender}</div>
            {summary && <div><b>Attendance:</b> {summary.daysPresent} of {summary.daysOpen} days</div>}
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={head}>Subject</th>
                {parts.map(p => <th key={p.key} style={head}>{p.label}<br /><small>({p.max})</small></th>)}
                <th style={head}>Total<br /><small>(100)</small></th>
                <th style={head}>Grade</th>
                <th style={head}>Remark</th>
              </tr>
            </thead>
            <tbody>
              {subjects.map(([code, name]) => {
                const s = scores[code];
                return (
                  <tr key={code}>
                    <td style={left}>{SUBJECTS[code] || name}</td>
                    {parts.map(p => <td key={p.key} style={cell}>{s ? s[p.key] : "-"}</td>)}
                    <td style={cell}><b>{s ? s.total : "-"}</b></td>
                    <td style={cell}><b>{s ? gradeOf(s.total).grade : "-"}</b></td>
                    <td style={cell}>{s ? gradeOf(s.total).remark : "-"}</td>
                  </tr>
                );
              })}
              <tr>
                <td style={{ ...left, fontWeight: 700 }} colSpan={parts.length + 1}>Total score ({withScores.length} subjects)</td>
                <td style={{ ...cell, fontWeight: 700 }}>{grandTotal}</td>
                <td style={{ ...cell, fontWeight: 700 }} colSpan={2}>Average: {average}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {summary && (
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 12 }}>
            <table style={{ borderCollapse: "collapse", flex: 1, minWidth: 220 }}>
              <thead><tr><th style={head} colSpan={2}>Character</th></tr></thead>
              <tbody>
                {AFFECTIVE.map(([k, name]) => (
                  <tr key={k}><td style={left}>{name}</td><td style={cell}>{summary.affective ? summary.affective[k] : "-"}</td></tr>
                ))}
              </tbody>
            </table>
            <table style={{ borderCollapse: "collapse", flex: 1, minWidth: 220 }}>
              <thead><tr><th style={head} colSpan={2}>Skills</th></tr></thead>
              <tbody>
                {PSYCHOMOTOR.map(([k, name]) => (
                  <tr key={k}><td style={left}>{name}</td><td style={cell}>{summary.psychomotor ? summary.psychomotor[k] : "-"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ fontSize: 12, marginTop: 8 }}>
          <b>Ratings:</b> {RATINGS.map(([n]) => n + " = " + ratingName[n]).join(" · ")}<br />
          <b>Grades:</b> {GRADES.map(g => g.grade + " (" + g.min + "+) " + g.remark).join(" · ")}
        </div>

        <div style={{ marginTop: 12, fontSize: 14 }}>
          <div style={{ borderTop: "1px solid #999", padding: "6px 0" }}>
            <b>{isPrimary ? "Class teacher's remark:" : "Form master's remark:"}</b> {summary && summary.formTeacherRemark ? summary.formTeacherRemark : "-"}
          </div>
          <div style={{ borderTop: "1px solid #999", padding: "6px 0" }}>
            <b>{isPrimary ? "Headteacher's remark:" : "Principal's remark:"}</b> {summary && summary.headRemark ? summary.headRemark : "-"}
          </div>
        </div>
      </div>

      <div className="no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <button disabled={!canPrint} onClick={() => window.print()}>Print / Save as PDF</button>
        <button disabled={!canPrint} onClick={savePicture}>Save as picture</button>
        <button className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={onClose}>Close</button>
      </div>
      {msg && <p className="no-print" role="status">{msg}</p>}
    </div>
  );
}
