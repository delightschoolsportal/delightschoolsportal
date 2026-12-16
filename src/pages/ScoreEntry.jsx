import { useEffect, useState } from "react";
import { doc, getDoc, getDocs, collection, query, where, writeBatch, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { classOptions } from "../branches";
import { SUBJECTS } from "../subjects";
import { periodKey } from "../fees";
import { componentsFor, totalOf, gradeOf } from "../grading";
import ScoreSheet from "./ScoreSheet";

// assignment = { classId, subjectId }. onClose() goes back to the list.
export default function ScoreEntry({ assignment, onClose }) {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const { classId, subjectId } = assignment;
  const classCode = classId.replace(branchId + "_", "");
  const className = Object.fromEntries(classOptions(section))[classCode] || classCode;
  const word = section === "primary" ? "pupil" : "student";

  const [config, setConfig] = useState(null);
  const [branchLocked, setBranchLocked] = useState(false);
  const [students, setStudents] = useState([]);
  const [rows, setRows] = useState({});
  const [lockedRows, setLockedRows] = useState({});
  const [search, setSearch] = useState("");
  const [sheet, setSheet] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const cfgSnap = await getDoc(doc(db, "academicConfig", "active"));
    if (!cfgSnap.exists()) return setMsg("The Director has not set the current session and term yet.");
    const cfg = cfgSnap.data();
    setConfig(cfg);
    const partsNow = componentsFor(cfg, section);

    const lockSnap = await getDoc(doc(db, "scoreLocks", branchId + "_" + periodKey(cfg.session, cfg.term)));
    setBranchLocked(lockSnap.exists() && lockSnap.data().locked === true);

    const sSnap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId), where("classId", "==", classId)));
    const list = sSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.status === "active");
    list.sort((a, b) => a.fullName.localeCompare(b.fullName));
    setStudents(list.map((s, idx) => ({ ...s, sn: idx + 1 })));

    const scSnap = await getDocs(query(
      collection(db, "scores"),
      where("branchId", "==", branchId), where("session", "==", cfg.session), where("term", "==", cfg.term),
      where("classId", "==", classId), where("subjectId", "==", subjectId)
    ));
    const start = {};
    const locks = {};
    scSnap.docs.forEach(d => {
      const s = d.data();
      const row = {};
      partsNow.forEach(p => { row[p.key] = s[p.key] === undefined ? "" : String(s[p.key]); });
      start[s.studentId] = row;
      if (s.locked) locks[s.studentId] = true;
    });
    setRows(start);
    setLockedRows(locks);
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the score sheet.")); }, []);

  const parts = componentsFor(config, section);
  const allLocked = !!(config && config.scoreWindowLocked);
  const windowLocked = allLocked || branchLocked;

  const q = search.trim().toLowerCase();
  const visibleStudents = q
    ? students.filter(s =>
        String(s.sn) === q ||
        (s.fullName || "").toLowerCase().includes(q) ||
        (s.admissionNo || "").toLowerCase().includes(q)
      )
    : students;

  function setValue(studentId, key, value) {
    const clean = value.replace(/[^0-9.]/g, "");
    setRows(r => ({ ...r, [studentId]: { ...(r[studentId] || {}), [key]: clean } }));
  }

  async function save() {
    setMsg("");
    const batch = writeBatch(db);
    let count = 0;
    for (const s of students) {
      const r = rows[s.id] || {};
      const anyTyped = parts.some(p => r[p.key] !== undefined && r[p.key] !== "");
      if (!anyTyped || lockedRows[s.id]) continue;

      const values = {};
      for (const p of parts) {
        const n = r[p.key] === undefined || r[p.key] === "" ? 0 : Number(r[p.key]);
        if (!Number.isFinite(n) || n < 0 || n > p.max) {
          return setMsg("Check " + p.label + " for #" + s.sn + " " + s.fullName + ": it must be between 0 and " + p.max + ".");
        }
        values[p.key] = n;
      }
      const total = totalOf(values);
      batch.set(doc(db, "scores", periodKey(config.session, config.term) + "_" + classId + "_" + subjectId + "_" + s.id), {
        session: config.session, term: config.term, section, branchId, classId, studentId: s.id, subjectId,
        ...values, total, grade: gradeOf(total).grade,
        enteredByUid: uid, updatedAt: serverTimestamp(), locked: false
      });
      count++;
    }
    if (count === 0) return setMsg("There is nothing to save yet.");
    if (!window.confirm("Save scores for " + count + " " + word + "(s)?")) return;
    setBusy(true);
    try {
      await batch.commit();
      setMsg("Saved scores for " + count + " " + word + "(s).");
      await load();
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--line)", textAlign: "left", whiteSpace: "nowrap" };
  const ghost = { color: "var(--ink)", borderColor: "var(--line)" };

  return (
    <div className="card">
      {sheet && <ScoreSheet data={sheet} onDone={() => setSheet(null)} />}

      <h2>{SUBJECTS[subjectId]} · {className}</h2>
      {config && <p>{config.session} · {config.term}</p>}
      {windowLocked && (
        <p className="err">
          Score entry is locked for this term{allLocked ? " by the Director" : " by your " + (section === "primary" ? "Headteacher" : "Principal")}. You can look but not change.
        </p>
      )}

      {students.length > 0 && (
        <div className="field">
          <label>Find by serial number, name or admission number</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="search"
              placeholder={"Type S/N (e.g. 14), " + word + " name or admission number…"}
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ flex: 1 }}
            />
            {search && (
              <button type="button" className="ghost" style={ghost} onClick={() => setSearch("")}>
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {students.length === 0 && <p>No {word}s in this class yet.</p>}
      {students.length > 0 && visibleStudents.length === 0 && <p>No matching {word} found.</p>}
      {visibleStudents.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={cell}>S/N</th>
                <th style={cell}>Name</th>
                {parts.map(p => <th key={p.key} style={cell}>{p.label}<br /><small>(max {p.max})</small></th>)}
                <th style={cell}>Total</th>
                <th style={cell}>Grade</th>
              </tr>
            </thead>
            <tbody>
              {visibleStudents.map(s => {
                const r = rows[s.id] || {};
                const total = totalOf(r);
                const typed = parts.some(p => r[p.key] !== undefined && r[p.key] !== "");
                const off = windowLocked || lockedRows[s.id];
                return (
                  <tr key={s.id}>
                    <td style={cell}><b>{s.sn}</b></td>
                    <td style={cell}><b>{s.fullName}</b><br /><small>{s.admissionNo}</small></td>
                    {parts.map(p => (
                      <td key={p.key} style={cell}>
                        <input inputMode="decimal" style={{ width: 64 }} disabled={off}
                          value={r[p.key] === undefined ? "" : r[p.key]}
                          onChange={e => setValue(s.id, p.key, e.target.value)} />
                      </td>
                    ))}
                    <td style={cell}><b>{typed ? total : "-"}</b></td>
                    <td style={cell}><b>{typed ? gradeOf(total).grade : "-"}</b></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        {!windowLocked && students.length > 0 && <button disabled={busy} onClick={save}>{busy ? "Saving…" : "Save scores"}</button>}
        {students.length > 0 && (
          <button type="button" className="ghost" style={ghost}
            onClick={() => setSheet({ branchId, className, students, config, subjectName: SUBJECTS[subjectId] })}>Print blank score sheet</button>
        )}
        <button type="button" className="ghost" style={ghost} onClick={onClose}>Back</button>
      </div>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
