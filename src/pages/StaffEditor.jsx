import { useState } from "react";
import { doc, collection, writeBatch, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase";
import { BRANCHES, STAFF_ROLES, ROLE_TITLES, LEVELS, classOptions } from "../branches";
import { SUBJECTS, subjectsForClass, levelOf } from "../subjects";

const NEEDS_CLASS = ["primary_class_teacher", "secondary_form_master"];
const TEACHES_SUBJECTS = ["secondary_subject_teacher", "secondary_form_master"];

// Lets the Director change a staff member's name, role, branch, class and subjects. onClose(true) means saved.
export default function StaffEditor({ user, onClose }) {
  const [f, setF] = useState({
    fullName: user.fullName,
    role: user.role,
    branchId: user.branchId,
    classCode: user.formClassId ? user.formClassId.replace(user.branchId + "_", "") : ""
  });
  const initialFormCodes = Array.isArray(user.formClassIds) && user.formClassIds.length
    ? user.formClassIds.map(id => id.replace(user.branchId + "_", ""))
    : (user.formClassId ? [user.formClassId.replace(user.branchId + "_", "")] : []);
  const [formClassCodes, setFormClassCodes] = useState(initialFormCodes);
  const [assignments, setAssignments] = useState(
    (user.subjectAssignments || []).map(a => ({ classCode: a.classId.replace(user.branchId + "_", ""), subjectId: a.subjectId }))
  );
  const [pick, setPick] = useState({ subject: "", classes: [] });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const section = BRANCHES[f.branchId].section;
  const allowedAt = STAFF_ROLES[f.role];
  const needsClass = NEEDS_CLASS.includes(f.role);
  const teachesSubjects = TEACHES_SUBJECTS.includes(f.role) && section === "secondary";
  const classes = classOptions(section);
  const classNames = Object.fromEntries(classes);

  const subjectOptions = (() => {
    const seen = {};
    classes.forEach(([c]) => subjectsForClass(c).forEach(([code, name]) => { seen[code] = name; }));
    return Object.entries(seen).sort((a, b) => a[1].localeCompare(b[1]));
  })();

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
    setPick(p => ({ ...p, classes: p.classes.includes(code) ? p.classes.filter(x => x !== code) : [...p.classes, code] }));
  }

  function toggleLevel(items) {
    const codes = items.map(([c]) => c);
    const allTicked = codes.every(c => pick.classes.includes(c));
    setPick({ ...pick, classes: allTicked ? pick.classes.filter(c => !codes.includes(c)) : [...new Set([...pick.classes, ...codes])] });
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

  const bySubject = {};
  assignments.forEach(a => {
    if (!bySubject[a.subjectId]) bySubject[a.subjectId] = [];
    bySubject[a.subjectId].push(a.classCode);
  });

  async function save(e) {
    e.preventDefault();
    setMsg("");
    if (!f.fullName.trim()) return setMsg("Please type the name.");
    if (allowedAt !== "both" && allowedAt !== section) return setMsg(ROLE_TITLES[f.role] + " can only be placed at a " + allowedAt + " branch.");
    const isFormMaster = f.role === "secondary_form_master";
    const chosenFormCodes = isFormMaster ? formClassCodes : (f.classCode ? [f.classCode] : []);
    if (needsClass && chosenFormCodes.length === 0) {
      return setMsg(isFormMaster ? "Please choose at least one class." : "Please choose the class.");
    }
    if (f.role === "secondary_subject_teacher" && assignments.length === 0) return setMsg("Please add at least one subject and its classes.");
    if (!window.confirm("Save the changes to " + f.fullName.trim() + "?")) return;
    setBusy(true);
    try {
      const me = auth.currentUser.uid;
      const batch = writeBatch(db);
      batch.update(doc(db, "users", user.uid), {
        fullName: f.fullName.trim(),
        role: f.role,
        section,
        branchId: f.branchId,
        formClassId: needsClass && chosenFormCodes.length ? f.branchId + "_" + chosenFormCodes[0] : null,
        formClassIds: isFormMaster && chosenFormCodes.length
          ? chosenFormCodes.map(c => f.branchId + "_" + c)
          : null,
        subjectAssignments: teachesSubjects && assignments.length
          ? assignments.map(a => ({ classId: f.branchId + "_" + a.classCode, subjectId: a.subjectId }))
          : null,
        updatedAt: serverTimestamp(),
        updatedBy: me
      });
      batch.set(doc(collection(db, "auditLogs")), {
        actorUid: me, actorRole: "director", branchId: f.branchId, section,
        action: "staff_edited", targetType: "user", targetId: user.uid, reason: f.fullName.trim() + " (" + ROLE_TITLES[f.role] + ")",
        timestamp: serverTimestamp()
      });
      await batch.commit();
      onClose(true);
    } catch (err) {
      setMsg("Not saved (" + (err.code || err.message) + ").");
      setBusy(false);
    }
  }

  const ghost = { color: "var(--ink)", borderColor: "var(--line)" };

  return (
    <form className="card" onSubmit={save}>
      <h2>Edit {user.fullName}</h2>
      <div className="field"><label>Full name</label>
        <input required value={f.fullName} onChange={e => setF({ ...f, fullName: e.target.value })} /></div>
      <div className="field"><label>Role</label>
        <select value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>
          {Object.keys(STAFF_ROLES).map(r => <option key={r} value={r}>{ROLE_TITLES[r]}</option>)}
        </select></div>
      <div className="field"><label>Branch</label>
        <select value={f.branchId} onChange={e => { setF({ ...f, branchId: e.target.value, classCode: "" }); setFormClassCodes([]); setAssignments([]); setPick({ subject: "", classes: [] }); }}>
          {Object.entries(BRANCHES).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
        </select></div>

      {needsClass && f.role === "primary_class_teacher" && (
        <div className="field"><label>Class</label>
          <select value={f.classCode} onChange={e => setF({ ...f, classCode: e.target.value })}>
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
          <h3 style={{ marginTop: 0 }}>Subjects taught</h3>
          {Object.keys(bySubject).length === 0 && <p>None yet.</p>}
          {Object.entries(bySubject).map(([subjectId, codes]) => (
            <div key={subjectId} style={{ display: "flex", gap: 8, alignItems: "center", margin: "6px 0" }}>
              <span style={{ flex: 1 }}><b>{SUBJECTS[subjectId]}</b>: {codes.map(c => classNames[c]).join(", ")}</span>
              <button type="button" className="ghost" style={ghost} onClick={() => setAssignments(assignments.filter(a => a.subjectId !== subjectId))}>Remove</button>
            </div>
          ))}
          <div className="field"><label>Add a subject</label>
            <select value={pick.subject} onChange={e => setPick({ subject: e.target.value, classes: [] })}>
              <option value="">Choose a subject</option>
              {subjectOptions.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select></div>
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
          <button type="button" onClick={addAssignment}>Add</button>
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        <button disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
        <button type="button" className="ghost" style={ghost} disabled={busy} onClick={() => onClose(false)}>Cancel</button>
      </div>
      {msg && <p role="alert" className="err">{msg}</p>}
    </form>
  );
}
