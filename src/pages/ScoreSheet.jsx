import { useEffect } from "react";
import { createPortal } from "react-dom";
import { BRANCHES } from "../branches";
import { BranchBadge } from "../components";
import { componentsFor } from "../grading";

// Prints a blank score sheet for one class, to write marks on by hand.
// data = { branchId, className, students, config, subjectName }. onDone() is called when printing ends.
export default function ScoreSheet({ data, onDone }) {
  const { branchId, className, students, config, subjectName } = data;
  const section = BRANCHES[branchId].section;
  const isPrimary = section === "primary";
  const parts = componentsFor(config, section);
  const logo = "./" + (isPrimary ? "logo-primary.png" : "logo-secondary.png");

  useEffect(() => {
    const done = () => { window.removeEventListener("afterprint", done); onDone(); };
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 400);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", done); };
  }, []);

  const cell = { border: "1px solid #444", padding: "0 4px", fontSize: 11.5, height: 25, textAlign: "left" };
  const mid = { ...cell, textAlign: "center" };
  const line = { display: "inline-block", borderBottom: "1px solid #444", minWidth: 150, height: 16, verticalAlign: "bottom" };
  const spare = [1, 2, 3];

  return createPortal(
    <div id="sheet-print-area">
      <style>{`
        #sheet-print-area { display: none; }
        @page { size: A4; margin: 0; }
        @media print {
          #root { display: none !important; }
          #sheet-print-area { display: block; padding: 10mm; background: #fff; color: #111; font-family: Arial, sans-serif; }
        }
      `}</style>

      <div style={{ textAlign: "center", marginBottom: 8 }}>
        <img src={logo} alt="" style={{ height: 50, objectFit: "contain" }} onError={e => { e.currentTarget.style.display = "none"; }} />
        <div style={{ fontSize: 18, fontWeight: 700 }}>{isPrimary ? "Delight Academy" : "Delight Secondary"}</div>
        <div style={{ margin: "3px 0" }}><BranchBadge branchId={branchId} /></div>
        <div style={{ fontSize: 14, fontWeight: 700 }}>SCORE SHEET · {className}</div>
        <div style={{ fontSize: 11 }}>{config ? config.session + " · " + config.term : ""}</div>
      </div>

      <div style={{ display: "flex", gap: 16, fontSize: 12, margin: "8px 0", flexWrap: "wrap" }}>
        <span>Subject: {subjectName ? <b>{subjectName}</b> : <span style={line} />}</span>
        <span>Teacher: <span style={line} /></span>
        <span>Date: <span style={{ ...line, minWidth: 90 }} /></span>
      </div>

      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            <th style={{ ...mid, width: 26 }}>S/N</th>
            <th style={{ ...mid, width: 92 }}>Admission no.</th>
            <th style={cell}>Name</th>
            {parts.map(p => <th key={p.key} style={{ ...mid, width: 54 }}>{p.label}<br /><span style={{ fontWeight: 400 }}>({p.max})</span></th>)}
            <th style={{ ...mid, width: 48 }}>Total<br /><span style={{ fontWeight: 400 }}>(100)</span></th>
            <th style={{ ...mid, width: 40 }}>Grade</th>
          </tr>
        </thead>
        <tbody>
          {students.map((s, i) => (
            <tr key={s.id} style={{ breakInside: "avoid" }}>
              <td style={mid}>{i + 1}</td>
              <td style={mid}>{s.admissionNo}</td>
              <td style={cell}>{s.fullName}</td>
              {parts.map(p => <td key={p.key} style={mid}></td>)}
              <td style={mid}></td>
              <td style={mid}></td>
            </tr>
          ))}
          {spare.map(n => (
            <tr key={"s" + n} style={{ breakInside: "avoid" }}>
              <td style={mid}>{students.length + n}</td>
              <td style={mid}></td>
              <td style={cell}></td>
              {parts.map(p => <td key={p.key} style={mid}></td>)}
              <td style={mid}></td>
              <td style={mid}></td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginTop: 22 }}>
        <span>Teacher's signature: <span style={{ ...line, minWidth: 170 }} /></span>
        <span>Checked by: <span style={{ ...line, minWidth: 170 }} /></span>
      </div>
    </div>,
    document.body
  );
}
