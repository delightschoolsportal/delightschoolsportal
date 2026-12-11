import { useState } from "react";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { doc, setDoc, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { auth, db, secondaryAuth } from "../firebase";
import { BRANCHES, STAFF_ROLES, ROLE_TITLES, LEVELS, classOptions } from "../branches";
import { SUBJECTS, subjectsForClass, levelOf } from "../subjects";

const NEEDS_CLASS = ["primary_class_teacher", "secondary_form_master"];
const TEACHES_SUBJECTS = ["secondary_subject_teacher", "secondary_form_master"];

// The Director uses it with no options. A Headteacher or Principal gets branchLock (their branch),
// roles (the roles they may add) and actorRole (their own role, for the activity log).
export default function StaffManager({ branchLock, roles, actorRole = "director" }) {
  const roleList = Object.keys(STAFF_ROLES).filter(r => !roles || roles.includes(r));
  const [f, setF] = useState({
    fullName: "", email: "", password: "",
    role: roles ? roles[0] : "admission_officer",
    branchId: branchLock || "PRI_MAIN",
    classCode: ""
  });
  const [formClassCodes, setFormClassCodes] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [pick, setPick] = useState({ subject: "", classes: [] });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });

  const section = BRANCHES[f.branchId].section;
  const allowedAt = STAFF_ROLES[f.role];
  const needsClass = NEEDS_CLASS.includes(f.role);
  const teachesSubjects = TEACHES_SUBJECTS.includes(f.role) && section === "secondary";

  const classes = classOptions(section);
  const classNames = Object.fromEntries(classes);

  // Every subject taught anywhere in this section
  const subjectOptions = (() => {
    const seen = {};
    classes.forEach(([c]) => subjectsForClass(c).forEach(([code, name]) => { seen[code] = name; }));
    return Object.entries(seen).sort((a, b) => a[1].localeCompare(b[1]));
  })();

  // Classes that take the chosen subject, grouped by level
  const validClasses = pick.subject
    ? classes.filter(([c]) => subjectsForClass(c).some(([code]) => code === pick.subject))
    : [];
  const levelGroups = LEVELS[section]
    .map(([lcode, lname]) => ({ lcode, lname, items: validClasses.filter(([c]) => levelOf(c) === lcode) }))
    .filter(g => g.items.length > 0);

  function toggleFormClass(code) {
    setFormClassCodes(prev => prev.includes(code) ? prev.filter(x => x !== code) : [...prev, code]);
  }

  function toggleFormLevel(items) {
    const codes = items.map(([c]) => c);
    const allTicked = codes.every(c => formClassCodes.includes(c));
    setFormClassCodes(allTicked
      ? formClassCodes.filter(c => !codes.includes(c))
      : [...new Set([...formClassCodes, ...codes])]);
  }

  function toggleClass(code) {
    setPick(p => ({
      ...p,
      classes: p.classes.includes(code) ? p.classes.filter(x => x !== code) : [...p.classes, code]
    }));
  }

  function toggleLevel(items) {
    const codes = items.map(([c]) => c);
    const allTicked = codes.every(c => pick.classes.includes(c));
    setPick({
      ...pick,
      classes: allTicked
        ? pick.classes.filter(c => !codes.includes(c))
        : [...new Set([...pick.classes, ...codes])]
    });
  }

  function addAssignment() {
    if (!pick.subject) return setMsg("Choose a subject first.");
    if (pick.classes.length === 0) return setMsg("Tick at least one class.");
    const next = [...assignments];
    pick.classes.forEach(c => {
      if (!next.some(a => a.classCode === c && a.subjectId === pick.subject)) next.push({ classCode: c, subjectId: pick.subject });
    });
    setAssignments(next);
    setPick({ subject: "", classes: [] });
    setMsg("");
  }

  function removeSubject(subjectId) {
    setAssignments(assignments.filter(a => a.subjectId !== subjectId));
  }

  const bySubject = {};
  assignments.forEach(a => {
    if (!bySubject[a.subjectId]) bySubject[a.subjectId] = [];
    bySubject[a.subjectId].push(a.classCode);
  });

  async function submit(e) {
    e.preventDefault();
    setMsg("");
    if (allowedAt !== "both" && allowedAt !== section) {
      return setMsg(ROLE_TITLES[f.role] + " can only be placed at a " + allowedAt + " branch.");
    }
    const isFormMaster = f.role === "secondary_form_master";
    const chosenFormCodes = isFormMaster ? formClassCodes : (f.classCode ? [f.classCode] : []);
    if (needsClass && chosenFormCodes.length === 0) {
      return setMsg(isFormMaster ? "Please choose at least one class." : "Please choose the class.");
    }
    if (f.role === "secondary_subject_teacher" && assignments.length === 0) {
      return setMsg("Please add at least one subject and its classes for this teacher.");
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
        formClassId: needsClass && chosenFormCodes.length ? f.branchId + "_" + chosenFormCodes[0] : null,
        formClassIds: isFormMaster && chosenFormCodes.length
          ? chosenFormCodes.map(c => f.branchId + "_" + c)
          : null,
        subjectAssignments: teachesSubjects && assignments.length
          ? assignments.map(a => ({ classId: f.branchId + "_" + a.classCode, subjectId: a.subjectId }))
          : null,
        accountStatus: "active",
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp()
      });
      await addDoc(collection(db, "auditLogs"), {
        actorUid: auth.currentUser.uid, actorRole: actorRole, branchId: f.branchId, section: section,
        action: "staff_created", targetType: "user", targetId: cred.user.uid, reason: f.role, timestamp: serverTimestamp()
      });
      setMsg("Created " + f.fullName + " (" + ROLE_TITLES[f.role] + ").");
      setF({ ...f, fullName: "", email: "", password: "", classCode: "" });
      setFormClassCodes([]);
      setAssignments([]);
      setPick({ subject: "", classes: [] });
    } catch (err) {
      setMsg("Could not create the account (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>{branchLock ? "Add a teacher" : "Create staff account"}</h2>
      <div className="field"><label>Full name</label>
        <input required value={f.fullName} onChange={set("fullName")} /></div>
      <div className="field"><label>Email</label>
        <input type="email" required value={f.email} onChange={set("email")} /></div>
      <div className="field"><label>Temporary password (at least 6 characters)</label>
        <input required minLength={6} value={f.password} onChange={set("password")} /></div>
      <div className="field"><label>Role</label>
        <select value={f.role} onChange={set("role")}>
          {roleList.map(r => <option key={r} value={r}>{ROLE_TITLES[r]}</option>)}
        </select></div>

      {branchLock ? (
        <div className="field"><label>Branch</label>
          <input disabled value={BRANCHES[branchLock].name} /></div>
      ) : (
        <div className="field"><label>Branch</label>
          <select value={f.branchId} onChange={e => { setF({ ...f, branchId: e.target.value, classCode: "" }); setFormClassCodes([]); setAssignments([]); setPick({ subject: "", classes: [] }); }}>
            {Object.entries(BRANCHES).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
          </select></div>
      )}

      {needsClass && f.role === "primary_class_teacher" && (
        <div className="field"><label>Class</label>
          <select value={f.classCode} onChange={set("classCode")}>
            <option value="">Choose a class</option>
            {classes.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select></div>
      )}

      {needsClass && f.role === "secondary_form_master" && (
        <div className="card" style={{ background: "var(--soft)", marginBottom: 12 }}>
          <h3 style={{ marginTop: 0 }}>Classes they look after (Form Master)</h3>
          {LEVELS[section].map(([lcode, lname]) => {
            const items = classes.filter(([c]) => levelOf(c) === lcode);
            if (items.length === 0) return null;
            const allTicked = items.every(([c]) => formClassCodes.includes(c));
            return (
              <div key={lcode} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", margin: "6px 0" }}>
                <b style={{ minWidth: 60 }}>{lname}</b>
                <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  <input type="checkbox" checked={allTicked} onChange={() => toggleFormLevel(items)} style={{ padding: 0 }} /> All
                </label>
                {items.map(([c, name]) => (
                  <label key={c} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                    <input type="checkbox" checked={formClassCodes.includes(c)} onChange={() => toggleFormClass(c)} style={{ padding: 0 }} />
                    {name.replace(lname + " ", "")}
                  </label>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {teachesSubjects && (
        <div className="card" style={{ background: "var(--soft)" }}>
          <h3 style={{ marginTop: 0 }}>Subjects taught{f.role === "secondary_form_master" ? " (if any)" : ""}</h3>

          {Object.keys(bySubject).length > 0 && (
            <div style={{ marginBottom: 12 }}>
              {Object.entries(bySubject).map(([subjectId, codes]) => (
                <div key={subjectId} style={{ display: "flex", gap: 8, alignItems: "center", margin: "6px 0" }}>
                  <span style={{ flex: 1 }}><b>{SUBJECTS[subjectId]}</b>: {codes.map(c => classNames[c]).join(", ")}</span>
                  <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={() => removeSubject(subjectId)}>Remove</button>
                </div>
              ))}
            </div>
          )}

          <div className="field"><label>Subject</label>
            <select value={pick.subject} onChange={e => setPick({ subject: e.target.value, classes: [] })}>
              <option value="">Choose a subject</option>
              {subjectOptions.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select></div>

          {levelGroups.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <p style={{ margin: "4px 0" }}>Tick the classes this teacher handles:</p>
              {levelGroups.map(g => {
                const allTicked = g.items.every(([c]) => pick.classes.includes(c));
                return (
                  <div key={g.lcode} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", margin: "6px 0" }}>
                    <b style={{ minWidth: 60 }}>{g.lname}</b>
                    <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      <input type="checkbox" checked={allTicked} onChange={() => toggleLevel(g.items)} style={{ padding: 0 }} /> All
                    </label>
                    {g.items.map(([c, name]) => (
                      <label key={c} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                        <input type="checkbox" checked={pick.classes.includes(c)} onChange={() => toggleClass(c)} style={{ padding: 0 }} />
                        {name.replace(g.lname + " ", "")}
                      </label>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          <button type="button" onClick={addAssignment}>Add</button>
        </div>
      )}

      <button disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}
