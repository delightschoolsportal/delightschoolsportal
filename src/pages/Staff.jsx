import { useState } from "react";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { doc, setDoc, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { auth, db, secondaryAuth } from "../firebase";
import { BRANCHES, STAFF_ROLES, ROLE_TITLES, LEVELS, classOptions } from "../branches";
import { SUBJECTS, subjectsForClass, levelOf } from "../subjects";

const NEEDS_CLASS = ["primary_class_teacher", "secondary_form_master"];
const TEACHES_SUBJECTS = ["secondary_subject_teacher", "secondary_form_master"];

export default function StaffManager() {
  const [f, setF] = useState({ fullName: "", email: "", password: "", role: "admission_officer", branchId: "PRI_MAIN", classCode: "" });
  const [assignments, setAssignments] = useState([]);
  const [pick, setPick] = useState({ cls: "", subject: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });

  const section = BRANCHES[f.branchId].section;
  const allowedAt = STAFF_ROLES[f.role];
  const needsClass = NEEDS_CLASS.includes(f.role);
  const teachesSubjects = TEACHES_SUBJECTS.includes(f.role) && section === "secondary";

  const classes = classOptions(section);
  const classNames = Object.fromEntries(classes);

  // Class choices for subjects: whole levels first ("JSS 1 (all arms)"), then single classes
  const classChoices = [
    ...LEVELS[section].map(([code, name]) => ["ALL:" + code, name + " (all arms)"]),
    ...classes
  ];

  // Subjects available for the chosen class (or the whole level)
  function subjectChoices() {
    if (!pick.cls) return [];
    if (pick.cls.startsWith("ALL:")) {
      const level = pick.cls.slice(4);
      const seen = {};
      classes.map(([c]) => c).filter(c => levelOf(c) === level).forEach(c => {
        subjectsForClass(c).forEach(([code, name]) => { seen[code] = name; });
      });
      return Object.entries(seen);
    }
    return subjectsForClass(pick.cls);
  }

  function addAssignment() {
    if (!pick.cls || !pick.subject) return setMsg("Choose a class and a subject first.");
    const codes = pick.cls.startsWith("ALL:")
      ? classes.map(([c]) => c).filter(c => levelOf(c) === pick.cls.slice(4))
      : [pick.cls];
    const valid = codes.filter(c => subjectsForClass(c).some(([code]) => code === pick.subject));
    if (valid.length === 0) return setMsg("That subject is not taken in that class.");
    const next = [...assignments];
    valid.forEach(c => {
      if (!next.some(a => a.classCode === c && a.subjectId === pick.subject)) next.push({ classCode: c, subjectId: pick.subject });
    });
    setAssignments(next);
    setPick({ cls: pick.cls, subject: "" });
    setMsg("");
  }

  function removeAssignment(i) {
    setAssignments(assignments.filter((_, n) => n !== i));
  }

  async function submit(e) {
    e.preventDefault();
    setMsg("");
    if (allowedAt !== "both" && allowedAt !== section) {
      return setMsg(ROLE_TITLES[f.role] + " can only be placed at a " + allowedAt + " branch.");
    }
    if (needsClass && !f.classCode) return setMsg("Please choose the class.");
    if (f.role === "secondary_subject_teacher" && assignments.length === 0) {
      return setMsg("Please add at least one class and subject for this teacher.");
    }
    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, f.email.trim(), f.password);
      await signOut(secondaryAuth);
      await setDoc(doc(db, "users", cred.user.uid), {
        fullName: f.fullName.trim(),
        role: f.role,
        section: section,
        branchId: f.branchId,
        formClassId: needsClass ? f.branchId + "_" + f.classCode : null,
        subjectAssignments: teachesSubjects && assignments.length
          ? assignments.map(a => ({ classId: f.branchId + "_" + a.classCode, subjectId: a.subjectId }))
          : null,
        accountStatus: "active",
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp()
      });
      await addDoc(collection(db, "auditLogs"), {
        actorUid: auth.currentUser.uid, actorRole: "director", branchId: f.branchId, section: section,
        action: "staff_created", targetType: "user", targetId: cred.user.uid, reason: f.role, timestamp: serverTimestamp()
      });
      setMsg("Created " + f.fullName + " (" + ROLE_TITLES[f.role] + ").");
      setF({ ...f, fullName: "", email: "", password: "", classCode: "" });
      setAssignments([]);
      setPick({ cls: "", subject: "" });
    } catch (err) {
      setMsg("Could not create the account (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Create staff account</h2>
      <div className="field"><label>Full name</label>
        <input required value={f.fullName} onChange={set("fullName")} /></div>
      <div className="field"><label>Email</label>
        <input type="email" required value={f.email} onChange={set("email")} /></div>
      <div className="field"><label>Temporary password (at least 6 characters)</label>
        <input required minLength={6} value={f.password} onChange={set("password")} /></div>
      <div className="field"><label>Role</label>
        <select value={f.role} onChange={set("role")}>
          {Object.keys(STAFF_ROLES).map(r => <option key={r} value={r}>{ROLE_TITLES[r]}</option>)}
        </select></div>
      <div className="field"><label>Branch</label>
        <select value={f.branchId} onChange={e => { setF({ ...f, branchId: e.target.value, classCode: "" }); setAssignments([]); setPick({ cls: "", subject: "" }); }}>
          {Object.entries(BRANCHES).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
        </select></div>

      {needsClass && (
        <div className="field"><label>{f.role === "primary_class_teacher" ? "Class" : "Class they look after (Form Master)"}</label>
          <select value={f.classCode} onChange={set("classCode")}>
            <option value="">Choose a class</option>
            {classes.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select></div>
      )}

      {teachesSubjects && (
        <div className="card" style={{ background: "var(--soft)" }}>
          <h3 style={{ marginTop: 0 }}>Subjects taught{f.role === "secondary_form_master" ? " (if any)" : ""}</h3>
          <div className="field"><label>Class</label>
            <select value={pick.cls} onChange={e => setPick({ cls: e.target.value, subject: "" })}>
              <option value="">Choose a class</option>
              {classChoices.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select></div>
          <div className="field"><label>Subject</label>
            <select value={pick.subject} onChange={e => setPick({ ...pick, subject: e.target.value })}>
              <option value="">Choose a subject</option>
              {subjectChoices().map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select></div>
          <button type="button" onClick={addAssignment}>Add</button>
          {assignments.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {assignments.map((a, i) => (
                <div key={a.classCode + a.subjectId} style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0" }}>
                  <span style={{ flex: 1 }}>{classNames[a.classCode]} · {SUBJECTS[a.subjectId]}</span>
                  <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={() => removeAssignment(i)}>Remove</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <button disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}
