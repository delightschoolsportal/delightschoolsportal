import { useEffect, useState } from "react";
import { doc, getDoc, getDocs, collection, query, where, writeBatch, serverTimestamp, arrayUnion } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { BRANCHES, classOptions } from "../branches";

const GRADUATED = "GRADUATED";

export default function Promotion() {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const classes = classOptions(section);
  const classNames = Object.fromEntries(classes);
  const secondaryBranches = Object.entries(BRANCHES).filter(([, b]) => b.section === "secondary");

  const [fromCode, setFromCode] = useState(classes[0][0]);
  const [toCode, setToCode] = useState(classes[1][0]);
  const [target, setTarget] = useState(secondaryBranches[0][0]);
  const [students, setStudents] = useState([]);
  const [ticked, setTicked] = useState({});
  const [session, setSession] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const fromId = branchId + "_" + fromCode;
  const graduating = toCode === GRADUATED;

  async function load() {
    const cfg = await getDoc(doc(db, "academicConfig", "active"));
    if (cfg.exists()) setSession(cfg.data().session);
    const snap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId), where("classId", "==", fromId)));
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.status === "active");
    list.sort((a, b) => a.fullName.localeCompare(b.fullName));
    setStudents(list);
    const all = {};
    list.forEach(s => { all[s.id] = true; });
    setTicked(all);
  }

  useEffect(() => { setMsg(""); load().catch(() => setMsg("Could not load the class.")); }, [fromCode]);

  const chosen = students.filter(s => ticked[s.id]);

  async function move() {
    setMsg("");
    if (chosen.length === 0) return setMsg("Please tick at least one pupil.");
    if (!graduating && toCode === fromCode) return setMsg("Please choose a different class to move to.");
    const where_ = graduating
      ? (section === "primary" ? "GRADUATED and moving on to " + BRANCHES[target].name : "GRADUATED (leaving the school)")
      : classNames[toCode];
    if (!window.confirm("Move " + chosen.length + " pupil(s) from " + classNames[fromCode] + " to " + where_ + "?")) return;
    setBusy(true);
    try {
      for (let i = 0; i < chosen.length; i += 150) {
        const batch = writeBatch(db);
        chosen.slice(i, i + 150).forEach(s => {
          const changes = {
            updatedAt: serverTimestamp(), updatedBy: uid,
            classHistory: arrayUnion({ classId: s.classId, session: session || "", movedOn: new Date().toISOString().slice(0, 10) })
          };
          if (graduating) {
            changes.status = "graduated";
            changes.graduatedAt = serverTimestamp();
            if (section === "primary") changes.graduatedToBranch = target;
          } else {
            changes.classId = branchId + "_" + toCode;
          }
          batch.update(doc(db, "students", s.id), changes);
          batch.set(doc(collection(db, "auditLogs")), {
            actorUid: uid, actorRole: "admission_officer", branchId, section,
            action: graduating ? "student_graduated" : "student_promoted",
            targetType: "student", targetId: s.id,
            reason: classNames[fromCode] + " to " + where_ + (session ? " · " + session : ""), timestamp: serverTimestamp()
          });
        });
        await batch.commit();
      }
      setMsg("Moved " + chosen.length + " pupil(s) to " + where_ + ".");
      await load();
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>Promotion and graduation</h2>
      <div className="field"><label>Move pupils from</label>
        <select value={fromCode} onChange={e => setFromCode(e.target.value)}>
          {classes.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
        </select></div>
      <div className="field"><label>To</label>
        <select value={toCode} onChange={e => setToCode(e.target.value)}>
          {classes.filter(([c]) => c !== fromCode).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          <option value={GRADUATED}>{section === "primary" ? "Graduated (moving on to Secondary)" : "Graduated (leaving the school)"}</option>
        </select></div>
      {graduating && section === "primary" && (
        <div className="field"><label>Secondary branch they are moving to</label>
          <select value={target} onChange={e => setTarget(e.target.value)}>
            {secondaryBranches.map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
          </select></div>
      )}

      <p>{chosen.length} of {students.length} pupil(s) ticked</p>
      {students.length > 0 && (
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }}
            onClick={() => { const all = {}; students.forEach(s => { all[s.id] = true; }); setTicked(all); }}>Tick all</button>
          <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }}
            onClick={() => setTicked({})}>Untick all</button>
        </div>
      )}
      {students.length === 0 && <p>No pupils in this class.</p>}
      {students.map(s => (
        <label key={s.id} style={{ display: "flex", gap: 8, alignItems: "center", margin: "6px 0" }}>
          <input type="checkbox" checked={!!ticked[s.id]} onChange={() => setTicked({ ...ticked, [s.id]: !ticked[s.id] })} style={{ padding: 0 }} />
          <span><b>{s.admissionNo}</b> · {s.fullName}</span>
        </label>
      ))}

      <button disabled={busy || students.length === 0} onClick={move}>{busy ? "Moving…" : "Move ticked pupils"}</button>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
