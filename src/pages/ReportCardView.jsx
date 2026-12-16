import { useState } from "react";
import { BranchBadge } from "../components";
import { BRANCHES, GRADES, classOptions } from "../branches";
import { SUBJECTS, subjectsForClass } from "../subjects";
import { AFFECTIVE, PSYCHOMOTOR, RATINGS } from "../traits";
import { componentsFor, gradeOf } from "../grading";
import { classRemark, headRemarkFor } from "../remarks";

const SHEET_THEMES = {
  primary: {
    accent: "#4b5320",
    accentDark: "#383f17",
    tint: "#eef2e6",
    border: "#8a9668",
    placeholderBg: "#eef2e6"
  },
  secondary: {
    accent: "#0f1e36",
    accentDark: "#081120",
    tint: "#e8edf5",
    border: "#4a6082",
    placeholderBg: "#e8edf5"
  }
};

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
  const [stampOk, setStampOk] = useState(true);
  const section = BRANCHES[student.branchId].section;
  const isPrimary = section === "primary";
  const palette = SHEET_THEMES[isPrimary ? "primary" : "secondary"];
  const school = isPrimary ? "Delight Academy" : "Delight Secondary";
  const logo = "./" + (isPrimary ? "logo-primary.png" : "logo-secondary.png");
  const stamp = "./" + (isPrimary ? "stamp-primary.png" : "stamp-secondary.png");
  const classCode = student.classId.replace(student.branchId + "_", "");
  const className = Object.fromEntries(classOptions(section))[classCode] || classCode;
  const parts = componentsFor(config, section);
  const subjects = subjectsForClass(classCode, student.branchId);
  const ratingName = Object.fromEntries(RATINGS);

  const withScores = subjects.filter(([code]) => scores[code]);
  const grandTotal = withScores.reduce((sum, [code]) => sum + scores[code].total, 0);
  const average = withScores.length ? Math.round((grandTotal / withScores.length) * 10) / 10 : 0;
  const overallGrade = withScores.length ? gradeOf(average).grade : "-";
  const attendanceRate = summary && summary.daysOpen ? summary.daysPresent / summary.daysOpen : 1;

  const posNum = summary && summary.position != null && summary.position !== "" ? Number(summary.position) : NaN;
  const isBakori = student.branchId === "PRI_BAK";
  const showBakoriTop3 = isBakori && !Number.isNaN(posNum) && posNum >= 1 && posNum <= 3;

  const cell = {
    border: `1px solid ${palette.border}`,
    padding: "2.5px 5px",
    fontSize: 11.5,
    textAlign: "center"
  };
  const left = { ...cell, textAlign: "left" };
  const head = {
    ...cell,
    background: palette.tint,
    color: palette.accentDark,
    fontWeight: 700
  };
  const totalRow = {
    background: palette.tint,
    color: palette.accentDark,
    fontWeight: 700
  };

  return (
    <div
      data-theme={section}
      style={{
        width: 794,
        background: "#fff",
        color: "#111",
        padding: 22,
        border: `2px solid ${palette.accent}`,
        borderRadius: 6,
        boxSizing: "border-box",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact"
      }}
    >
      <div style={{ textAlign: "center" }}>
        {logoOk && (
          <img
            src={logo}
            alt=""
            onError={() => setLogoOk(false)}
            style={{ height: 54, objectFit: "contain" }}
          />
        )}
        <div style={{ fontSize: 20, fontWeight: 700, color: palette.accentDark }}>{school}</div>
        <div style={{ fontSize: 11 }}>Centre for Academic Excellence</div>
        <div style={{ margin: "3px 0" }}><BranchBadge branchId={student.branchId} /></div>
        <div style={{ fontSize: 14, fontWeight: 700, color: palette.accent }}>
          TERMINAL REPORT CARD · {config.session} · {config.term}
        </div>
      </div>

      <div style={{ display: "flex", gap: 12, alignItems: "center", margin: "7px 0" }}>
        {student.passportUrl
          ? <img src={thumb(student.passportUrl)} alt="" crossOrigin="anonymous" style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 4, border: `1px solid ${palette.border}` }} />
          : <div style={{ width: 72, height: 72, background: palette.placeholderBg, border: `1px solid ${palette.border}`, borderRadius: 4 }} />}
        <div style={{ flex: 1, fontSize: 12.5, lineHeight: 1.5 }}>
          <div><b>Name:</b> {student.fullName}</div>
          <div><b>Admission number:</b> {student.admissionNo} · <b>Class:</b> {className} · <b>Gender:</b> {student.gender}</div>
          <div>
            {summary && <><b>Attendance:</b> {summary.daysPresent} of {summary.daysOpen} days · </>}
            {isBakori ? (
              showBakoriTop3 ? (
                <>
                  <b>Position:</b> {ordinal(posNum)} of {summary.classSize} · <b>Overall grade:</b> {overallGrade}
                </>
              ) : (
                <b>Overall grade:</b>
              )
            ) : (
              <>
                <b>Position:</b> {summary && summary.position ? ordinal(summary.position) + " of " + summary.classSize : "-"}
              </>
            )}
            {isBakori && !showBakoriTop3 && <> {overallGrade}</>}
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
          <tr style={totalRow}>
            <td style={{ ...left, ...totalRow }} colSpan={parts.length + 1}>Total score ({withScores.length} subjects)</td>
            <td style={{ ...cell, ...totalRow }}>{grandTotal}</td>
            <td style={{ ...cell, ...totalRow }} colSpan={2}>Average: {average}</td>
          </tr>
        </tbody>
      </table>

      {summary && (
        <div style={{ display: "flex", gap: 10, marginTop: 7 }}>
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

      <div style={{ marginTop: 7, fontSize: 12.5 }}>
        <div style={{ borderTop: `1px solid ${palette.border}`, padding: "4px 0" }}>
          <b>{isPrimary ? "Class teacher's remark:" : "Form master's remark:"}</b>{" "}
          {summary && summary.formTeacherRemark ? summary.formTeacherRemark : (withScores.length ? classRemark(average, attendanceRate) : "-")}
        </div>
        <div style={{ borderTop: `1px solid ${palette.border}`, padding: "6px 0 0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
          <div style={{ flex: 1 }}>
            <b>{isPrimary ? "Headteacher's remark:" : "Principal's remark:"}</b>{" "}
            {summary && summary.headRemark ? summary.headRemark : (withScores.length ? headRemarkFor(average, attendanceRate) : "-")}
          </div>
          {stampOk && (
            <img
              src={stamp}
              alt=""
              onError={() => setStampOk(false)}
              style={{ width: 240, height: 82, objectFit: "contain", objectPosition: "right center", flexShrink: 0 }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
