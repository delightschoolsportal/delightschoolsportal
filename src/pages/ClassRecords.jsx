import { useEffect, useState } from "react";
import { doc, getDoc, getDocs, setDoc, collection, query, where, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { periodKey } from "../fees";
import { AFFECTIVE, PSYCHOMOTOR, RATINGS } from "../traits";

const GOOD_VALUE = RATINGS.find(([, label]) => label === "Good")?.[0] ?? 3;

function RatingSelect({ label, value, onChange }) {
  return (
    <div className="field">
      <label>{label}</label>
      <select value={value === undefined ? "" : value} onChange={e => onChange(e.target.value === "" ? undefined : Number(e.target.value))}>
        <option value="">Choose (defaults to Good)</option>
        {RATINGS.map(([n, name]) => <option key={n} value={n}>{n} · {name}</option>)}
      </select>
    </div>
  );
}

// classId = the class this teacher looks after
export default function ClassRecords({ classId }) {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const word = section === "primary" ? "pupil" : "student";

  const [config, setConfig] = useState(null);
  const [students, setStudents] = useState([]);
  const [summaries, setSummaries] = useState({});
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const cfgSnap = await getDoc(doc(db, "academicConfig", "active"));
    if (!cfgSnap.exists()) return setMsg("The Director has not set the current session and term yet.");
    const cfg = cfgSnap.data();
    setConfig(cfg);

    const sSnap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId), where("classId", "==", classId)));
    const list = sSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.status === "active");
    list.sort((a, b) => a.fullName.localeCompare(b.fullName));
    setStudents(list.map((s, idx) => ({ ...s, sn: idx + 1 })));

    const tSnap = await getDocs(query(
      collection(db, "studentTermSummaries"),
      where("branchId", "==", branchId), where("session", "==", cfg.session), where("term", "==", cfg.term), where("classId", "==", classId)
    ));
    const map = {};
    tSnap.docs.forEach(d => { map[d.data().studentId] = d.data(); });
    setSummaries(map);
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the class.")); }, []);

  // The days-school-opened number is the same for the whole class, so reuse it
  function lastDaysOpen() {
    const any = Object.values(summaries).find(s => s.daysOpen);
    return any ? String(any.daysOpen) : "";
  }

  function openPupil(s) {
    const t = summaries[s.id];
    setSelected(s);
    setMsg("");
    setF({
      daysPresent: t ? String(t.daysPresent) : "",
      daysOpen: t ? String(t.daysOpen) : lastDaysOpen(),
      affective: t && t.affective ? { ...t.affective } : {},
      psychomotor: t && t.psychomotor ? { ...t.psychomotor } : {},
      remark: t && t.formTeacherRemark ? t.formTeacherRemark : ""
    });
    window.scrollTo(0, 0);
  }

  function setAll(value) {
    if (!value) return;
    const n = Number(value);
    const a = {};
    const p = {};
    AFFECTIVE.forEach(([k]) => { a[k] = n; });
    PSYCHOMOTOR.forEach(([k]) => { p[k] = n; });
    setF({ ...f, affective: a, psychomotor: p });
  }

  async function save(e) {
    e.preventDefault();
    setMsg("");
    const present = Number(f.daysPresent);
    const open = Number(f.daysOpen);
    if (!Number.isInteger(present) || !Number.isInteger(open) || present < 0 || open <= 0) return setMsg("Please type the days present and the days the school opened.");
    if (present > open) return setMsg("Days present cannot be more than the days the school opened.");

    const affective = {};
    const psychomotor = {};
    AFFECTIVE.forEach(([k]) => {
      affective[k] = f.affective[k] !== undefined ? f.affective[k] : GOOD_VALUE;
    });
    PSYCHOMOTOR.forEach(([k]) => {
      psychomotor[k] = f.psychomotor[k] !== undefined ? f.psychomotor[k] : GOOD_VALUE;
    });

    setBusy(true);
    try {
      await setDoc(doc(db, "studentTermSummaries", periodKey(config.session, config.term) + "_" + selected.id), {
        session: config.session, term: config.term, section, branchId, classId, studentId: selected.id,
        daysPresent: present, daysOpen: open,
        affective, psychomotor,
        formTeacherRemark: f.remark.trim(), remarkByUid: uid, updatedAt: serverTimestamp()
      }, { merge: true });

      setMsg("Saved for #" + selected.sn + " " + selected.fullName + ".");
      setSelected(null);
      setF(null);
      await load();
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  const q = search.trim().toLowerCase();
  const visibleStudents = q
    ? students.filter(s =>
        String(s.sn) === q ||
        (s.fullName || "").toLowerCase().includes(q) ||
        (s.admissionNo || "").toLowerCase().includes(q)
      )
    : students;

  return (
    <>
      {selected && f && (
        <form className="card" onSubmit={save}>
          <h2>#{selected.sn} · {selected.fullName}</h2>
          <p>{selected.admissionNo}{config ? " · " + config.session + " " + config.term : ""}</p>
          <div className="field"><label>Days present</label>
            <input inputMode="numeric" value={f.daysPresent} onChange={e => setF({ ...f, daysPresent: e.target.value.replace(/[^0-9]/g, "") })} /></div>
          <div className="field"><label>Number of days the school opened</label>
            <input inputMode="numeric" value={f.daysOpen} onChange={e => setF({ ...f, daysOpen: e.target.value.replace(/[^0-9]/g, "") })} /></div>
          <div className="field"><label>Set all ratings to (optional)</label>
            <select value="" onChange={e => setAll(e.target.value)}>
              <option value="">Optional: fill all ratings, otherwise defaults to Good</option>
              {RATINGS.map(([n, name]) => <option key={n} value={n}>{n} · {name}</option>)}
            </select></div>

          <h3>Character (optional · defaults to Good)</h3>
          {AFFECTIVE.map(([k, name]) => (
            <RatingSelect key={k} label={name} value={f.affective[k]} onChange={v => setF({ ...f, affective: { ...f.affective, [k]: v } })} />
          ))}

          <h3>Skills (optional · defaults to Good)</h3>
          {PSYCHOMOTOR.map(([k, name]) => (
            <RatingSelect key={k} label={name} value={f.psychomotor[k]} onChange={v => setF({ ...f, psychomotor: { ...f.psychomotor, [k]: v } })} />
          ))}

          <div className="field"><label>Your remark (optional: if left empty, the report card writes one automatically)</label>
            <textarea rows={3} maxLength={300} value={f.remark} onChange={e => setF({ ...f, remark: e.target.value })}
              style={{ font: "inherit", padding: 10, borderRadius: 8, border: "1px solid var(--line)" }} /></div>

          <div style={{ display: "flex", gap: 8 }}>
            <button disabled={busy}>{busy ? "Saving…" : "Save"}</button>
            <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} disabled={busy} onClick={() => { setSelected(null); setF(null); }}>Cancel</button>
          </div>
          {msg && <p role="alert" className="err">{msg}</p>}
        </form>
      )}

      <div className="card">
        <h2>Attendance, ratings and remarks</h2>
        {config && <p>{config.session} · {config.term}</p>}
        {!selected && msg && <p role="status">{msg}</p>}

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
                <button
                  type="button"
                  className="ghost"
                  style={{ color: "var(--ink)", borderColor: "var(--line)" }}
                  onClick={() => setSearch("")}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {students.length === 0 && <p>No {word}s in this class yet.</p>}
        {students.length > 0 && visibleStudents.length === 0 && <p>No matching {word} found.</p>}

        {visibleStudents.map(s => {
          const done = !!summaries[s.id];
          return (
            <div key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0", flexWrap: "wrap" }}>
              <span style={{ minWidth: 28, fontWeight: 700, color: "var(--ink)" }}>{s.sn}.</span>
              <span style={{ flex: 1, minWidth: 200 }}><b>{s.fullName}</b><br /><small>{s.admissionNo} · {done ? "Done" : "Not done"}</small></span>
              <button type="button" onClick={() => openPupil(s)}>{done ? "Edit" : "Fill in"}</button>
            </div>
          );
        })}
      </div>
    </>
  );
}
