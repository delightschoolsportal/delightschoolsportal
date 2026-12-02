import { useState } from "react";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { doc, collection, writeBatch, serverTimestamp } from "firebase/firestore";
import { auth, db, secondaryAuth } from "../firebase";

// Creates the one login that the pupil and parent share. onClose(true) means a login was made.
export default function StudentLogin({ student, branchId, section, onClose }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function create(e) {
    e.preventDefault();
    setMsg("");
    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, email.trim(), password);
      await signOut(secondaryAuth);
      const uid = auth.currentUser.uid;
      const batch = writeBatch(db);
      batch.set(doc(db, "users", cred.user.uid), {
        fullName: student.fullName, role: "student", section, branchId,
        formClassId: null, subjectAssignments: null, studentId: student.id,
        accountStatus: "active", createdBy: uid, createdAt: serverTimestamp()
      });
      batch.update(doc(db, "students", student.id), { studentAuthUid: cred.user.uid, updatedAt: serverTimestamp(), updatedBy: uid });
      batch.set(doc(collection(db, "auditLogs")), {
        actorUid: uid, actorRole: "admission_officer", branchId, section, action: "student_login_created",
        targetType: "student", targetId: student.id, reason: student.admissionNo, timestamp: serverTimestamp()
      });
      await batch.commit();
      onClose(true);
    } catch (err) {
      setMsg("Could not create the login (" + (err.code || err.message) + ").");
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={create}>
      <h2>Create login for {student.fullName}</h2>
      <p>{student.admissionNo}. The pupil and the parent will use this one login to see fees, receipts and the report card.</p>
      {student.studentAuthUid ? (
        <>
          <p className="err">This pupil already has a login.</p>
          <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={() => onClose(false)}>Close</button>
        </>
      ) : (
        <>
          <div className="field"><label>Email (the parent's real email is best, so a forgotten password can be reset)</label>
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div className="field"><label>Temporary password (at least 6 characters)</label>
            <input required minLength={6} value={password} onChange={e => setPassword(e.target.value)} /></div>
          <div style={{ display: "flex", gap: 8 }}>
            <button disabled={busy}>{busy ? "Creating…" : "Create login"}</button>
            <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} disabled={busy} onClick={() => onClose(false)}>Cancel</button>
          </div>
          {msg && <p role="alert" className="err">{msg}</p>}
        </>
      )}
    </form>
  );
}
