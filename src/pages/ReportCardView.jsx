import { useState } from "react";
import { BranchBadge } from "../components";
import { BRANCHES, GRADES, classOptions } from "../branches";
import { SUBJECTS, subjectsForClass } from "../subjects";
import { AFFECTIVE, PSYCHOMOTOR, RATINGS } from "../traits";
import { componentsFor, gradeOf } from "../grading";
import { classRemark, headRemarkFor } from "../remarks";

function thumb(url) {
  return url.replace("/upload/", "/upload/f_auto,q_auto,w_200,h_200,c_fill,g_face/");
}

function ordinal(n) {
  const r = n % 100;
  if (r >= 11 && r <= 13) return n + "th";
  const last = n % 10;
  return n + (last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th");
}

// The report card page. scores = { subjectId: scoreDoc }, summary = the pupil's term summary (or null).
export default function ReportCardView({ student, config, scores, summary }) {
  const [logoOk, setLogoOk] = useState(true);
  const section = BRANCHES[student.branchId].section;
  const isPrimary = section === "primary";
  const school = isPrimary ? "Delight Academy" : "Delight Secondary";
  const logo = "./" + (isPrimary ? "logo-primary.png" : "logo-secondary.png");
  const classCode = student.classId.replace(student.branchId + "_", "");
  const className = Object.fromEntries(classOptions(section))[classCode] || classCode;
  const parts = componentsFor(config, section);
  const subjects = subjectsForClass(classCode, student.branchId);
  const ratingName = Object.fromEntries(RATINGS);

  const withScores = subjects.filter(([code]) => scores[code]);
  const grandTotal = withScores.reduce((sum, [code]) => sum + scores[code].total, 0);
  const average = withScores.length ? Math.round((grandTotal / withScores.length) * 10) / 10 : 0;
  const attendanceRate = summary && summary.daysOpen ? summary.daysPresent / summary.daysOpen : 1;

  const cell = { border: "1px solid #888", padding: "2px 4px", fontSize: 11.5, textAlign: "center" };
  const left = { ...cell, textAlign: "left" };
  const head = { ...cell, background: "#eee", fontWeight: 700 };

  return (
    <div style={{ width: 794, background: "#fff", color: "#111", padding: 26, border: "1px solid var(--line)", boxSizing: "border-box" }}>
      <div style={{ textAlign: "center" }}>
        {logoOk && <img src={logo} alt="" onError={() => setLogoOk(false)} style={{ height: 56, objectFit: "contain" }} />}
        <div style={{ fontSize: 20, fontWeight: 700 }}>{school}</div>
        <div style={{ fontSize: 11 }}>Centre for Academic Excellence</div>
        <div style={{ margin: "4px 0" }}><BranchBadge branchId={student.branchId} /></div>
        <div style={{ fontSize: 14, fontWeight: 700 }}>TERMINAL REPORT CARD · {config.session} · {config.term}</div>
      </div>

      <div style={{ display: "flex", gap: 12, alignItems: "center", margin: "8px 0" }}>
        {student.passportUrl
          ? <img src={thumb(student.passportUrl)} alt="" crossOrigin="anonymous" style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 4 }} />
          : <div style={{ width: 72, height: 72, background: "#eee", borderRadius: 4 }} />}
        <div style={{ flex: 1, fontSize: 12.5, lineHeight: 1.5 }}>
          <div><b>Name:</b> {student.fullName}</div>
          <div><b>Admission number:</b> {student.admissionNo} · <b>Class:</b> {className} · <b>Gender:</b> {student.gender}</div>
          <div>
            {summary && <><b>Attendance:</b> {summary.daysPresent} of {summary.daysOpen} days · </>}
            <b>Position:</b> {summary && summary.position ? ordinal(summary.position) + " of " + summary.classSize : "-"}
          </div>
        </div>
      </div>

      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            <th style={head}>Subject</th>
            {parts.map(p => <th key={p.key} style={head}>{p.label} ({p.max})</th>)}
            <th style={head}>Total (100)</th>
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

      {summary && (
        <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
          <table style={{ borderCollapse: "collapse", flex: 1 }}>
            <thead><tr><th style={head} colSpan={2}>Character</th></tr></thead>
            <tbody>
              {AFFECTIVE.map(([k, name]) => (
                <tr key={k}><td style={left}>{name}</td><td style={cell}>{summary.affective ? summary.affective[k] : "-"}</td></tr>
              ))}
            </tbody>
          </table>
          <table style={{ borderCollapse: "collapse", flex: 1 }}>
            <thead><tr><th style={head} colSpan={2}>Skills</th></tr></thead>
            <tbody>
              {PSYCHOMOTOR.map(([k, name]) => (
                <tr key={k}><td style={left}>{name}</td><td style={cell}>{summary.psychomotor ? summary.psychomotor[k] : "-"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ fontSize: 10.5, marginTop: 6 }}>
        <b>Ratings:</b> {RATINGS.map(([n]) => n + " = " + ratingName[n]).join(" · ")}<br />
        <b>Grades:</b> {GRADES.map(g => g.grade + " (" + g.min + "+) " + g.remark).join(" · ")}
      </div>

      <div style={{ marginTop: 8, fontSize: 12.5 }}>
        <div style={{ borderTop: "1px solid #888", padding: "4px 0" }}>
          <b>{isPrimary ? "Class teacher's remark:" : "Form master's remark:"}</b>{" "}
          {summary && summary.formTeacherRemark ? summary.formTeacherRemark : (withScores.length ? classRemark(average, attendanceRate) : "-")}
        </div>
        <div style={{ borderTop: "1px solid #888", padding: "4px 0" }}>
          <b>{isPrimary ? "Headteacher's remark:" : "Principal's remark:"}</b>{" "}
          {summary && summary.headRemark ? summary.headRemark : (withScores.length ? headRemarkFor(average, attendanceRate) : "-")}
        </div>
      </div>
    </div>
  );
}
