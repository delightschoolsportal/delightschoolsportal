import { useState } from "react";
import { doc, collection, writeBatch, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

// Shows a box to change one pupil's details, or to archive the pupil.
// student: the pupil (including id). classes: list of [code, name]. onClose(true) means something changed.
export default function StudentEditor({ student, classes, branchId, section, uid, onClose }) {
  const [f, setF] = useState({
    fullName: student.fullName,
    gender: student.gender,
    dateOfBirth: student.dateOfBirth,
    classCode: student.classId.replace(branchId + "_", ""),
    guardianName: student.guardianName,
    guardianPhone: student.guardianPhone
  });
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    if (!reason.trim()) return setMsg("Please write the reason for this change.");
    if (!window.confirm("Save these changes to " + student.fullName + "?")) return;
    setBusy(true);
    setMsg("");
    try {
      const newData = {
        fullName: f.fullName.trim(),
        gender: f.gender,
        dateOfBirth: f.dateOfBirth,
        classId: branchId + "_" + f.classCode,
        guardianName: f.guardianName.trim(),
        guardianPhone: f.guardianPhone.trim()
      };
      const before = {
        fullName: student.fullName, gender: student.gender, dateOfBirth: student.dateOfBirth,
        classId: student.classId, guardianName: student.guardianName, guardianPhone: student.guardianPhone
      };
      const batch = writeBatch(db);
      batch.update(doc(db, "students", student.id), { ...newData, updatedAt: serverTimestamp(), updatedBy: uid });
      batch.set(doc(collection(db, "auditLogs")), {
        actorUid: uid, actorRole: "admission_officer", branchId, section,
        action: "student_edited", targetType: "student", targetId: student.id,
        reason: reason.trim(), beforeSummary: before, afterSummary: newData, timestamp: serverTimestamp()
      });
      await batch.commit();
      onClose(true);
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
      setBusy(false);
    }
  }

  async function archive() {
    if (!reason.trim()) return setMsg("Please write the reason before archiving.");
    if (!window.confirm("Archive " + student.fullName + "? They will be removed from the active list. Their records are kept safe.")) return;
    setBusy(true);
    setMsg("");
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "students", student.id), {
        status: "archived", deletedAt: serverTimestamp(), deletedBy: uid, deletionReason: reason.trim(),
        updatedAt: serverTimestamp(), updatedBy: uid
      });
      batch.set(doc(collection(db, "auditLogs")), {
        actorUid: uid, actorRole: "admission_officer", branchId, section,
        action: "student_archived", targetType: "student", targetId: student.id,
        reason: reason.trim(), timestamp: serverTimestamp()
      });
      await batch.commit();
      onClose(true);
    } catch (err) {
      setMsg("Not archived. Check your internet and try again (" + (err.code || err.message) + ").");
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>Edit {student.fullName}</h2>
      <p>Admission number: <b>{student.admissionNo}</b> (cannot be changed)</p>
      <div className="field"><label>Full name</label>
        <input required value={f.fullName} onChange={set("fullName")} /></div>
      <div className="field"><label>Gender</label>
        <select value={f.gender} onChange={set("gender")}><option>Male</option><option>Female</option></select></div>
      <div className="field"><label>Date of birth</label>
        <input type="date" required value={f.dateOfBirth} onChange={set("dateOfBirth")} /></div>
      <div className="field"><label>Class</label>
        <select value={f.classCode} onChange={set("classCode")}>
          {classes.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select></div>
      <div className="field"><label>Guardian name</label>
        <input required value={f.guardianName} onChange={set("guardianName")} /></div>
      <div className="field"><label>Guardian phone</label>
        <input required inputMode="tel" value={f.guardianPhone} onChange={set("guardianPhone")} /></div>
      <div className="field"><label>Reason (needed for saving a change or archiving)</label>
        <input value={reason} onChange={e => setReason(e.target.value)} /></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button disabled={busy}>{busy ? "Please wait…" : "Save changes"}</button>
        <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} disabled={busy} onClick={() => onClose(false)}>Cancel</button>
        <button type="button" disabled={busy} style={{ background: "#a4262c", borderColor: "#a4262c" }} onClick={archive}>Archive</button>
      </div>
      {msg && <p role="alert" className="err">{msg}</p>}
    </form>
  );
}
