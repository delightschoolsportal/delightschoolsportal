import { useEffect, useState } from "react";
import { doc, runTransaction, collection, query, where, getDocs, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { BRANCHES, classOptions, admissionNo } from "../branches";

function thumb(url) {
  return url.replace("/upload/", "/upload/f_auto,q_auto,w_100,h_100,c_fill,g_face/");
}

// For a Secondary branch's Admission Officer: Primary graduates sent to this branch
export default function Incoming({ onDone }) {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const jss1 = classOptions("secondary").filter(([code]) => code.startsWith("JSS1"));

  const [list, setList] = useState([]);
  const [ticked, setTicked] = useState({});
  const [toCode, setToCode] = useState(jss1[0][0]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const snap = await getDocs(query(collection(db, "students"), where("graduatedToBranch", "==", branchId)));
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .filter(s => s.status === "graduated" && !s.secondaryStudentId)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    setList(rows);
    const all = {};
    rows.forEach(s => { all[s.id] = true; });
    setTicked(all);
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the incoming list.")); }, []);

  const chosen = list.filter(s => ticked[s.id]);

  // Admits one group: takes the next numbers, creates the new records and marks the old ones as received
  async function admitGroup(group, year) {
    const seqId = branchId + "_" + section + "_" + year;
    return runTransaction(db, async tx => {
      const seqRef = doc(db, "admissionSequences", seqId);
      const seq = await tx.get(seqRef);
      let n = seq.exists() ? seq.data().lastNumber : 0;
      const numbers = [];
      group.forEach(src => {
        n += 1;
        const admNo = admissionNo(branchId, year, n);
        const newId = seqId + "_" + n;
        tx.set(doc(db, "students", newId), {
          admissionNo: admNo, admissionSeq: n,
          fullName: src.fullName, gender: src.gender, dateOfBirth: src.dateOfBirth,
          section, branchId, classId: branchId + "_" + toCode,
          guardianName: src.guardianName, guardianPhone: src.guardianPhone,
          passportUrl: src.passportUrl || null, passportPublicId: src.passportPublicId || null,
          studentAuthUid: null, status: "active",
          previousStudentId: src.id, previousAdmissionNo: src.admissionNo,
          createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid
        });
        tx.update(doc(db, "students", src.id), {
          secondaryStudentId: newId, secondaryAdmissionNo: admNo,
          receivedAt: serverTimestamp(), receivedBy: uid, updatedAt: serverTimestamp(), updatedBy: uid
        });
        tx.set(doc(collection(db, "auditLogs")), {
          actorUid: uid, actorRole: "admission_officer", branchId, section,
          action: "student_admitted_from_primary", targetType: "student", targetId: newId,
          reason: src.admissionNo + " to " + admNo, timestamp: serverTimestamp()
        });
        numbers.push(admNo);
      });
      tx.set(seqRef, { lastNumber: n });
      return numbers;
    });
  }

  async function admit() {
    setMsg("");
    if (chosen.length === 0) return setMsg("Please tick at least one student.");
    const className = jss1.find(c => c[0] === toCode)[1];
    if (!window.confirm("Admit " + chosen.length + " student(s) into " + className + " at " + BRANCHES[branchId].name + "? Each will get a new Secondary admission number.")) return;
    setBusy(true);
    const year = new Date().getFullYear();
    let done = 0;
    let first = "";
    let last = "";
    try {
      for (let i = 0; i < chosen.length; i += 30) {
        const numbers = await admitGroup(chosen.slice(i, i + 30), year);
        if (!first) first = numbers[0];
        last = numbers[numbers.length - 1];
        done += numbers.length;
      }
      setMsg("Admitted " + done + " student(s): " + first + " to " + last + ".");
      await load();
      if (onDone) onDone();
    } catch (err) {
      setMsg("Stopped after " + done + " admitted (" + (err.code || err.message) + "). Check your internet and try again. Students already admitted will not appear again.");
      await load();
      if (onDone) onDone();
    }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>Incoming from Primary ({list.length})</h2>
      <p>Pupils who finished Primary and were sent to this branch. Admit them into JSS 1 to give each a new Secondary admission number.</p>
      {list.length === 0 && <p>No one is waiting to be admitted.</p>}
      {list.length > 0 && (
        <>
          <div className="field"><label>Admit into</label>
            <select value={toCode} onChange={e => setToCode(e.target.value)}>
              {jss1.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select></div>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }}
              onClick={() => { const all = {}; list.forEach(s => { all[s.id] = true; }); setTicked(all); }}>Tick all</button>
            <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={() => setTicked({})}>Untick all</button>
          </div>
          {list.map(s => (
            <label key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", margin: "6px 0" }}>
              <input type="checkbox" checked={!!ticked[s.id]} onChange={() => setTicked({ ...ticked, [s.id]: !ticked[s.id] })} style={{ padding: 0 }} />
              {s.passportUrl
                ? <img src={thumb(s.passportUrl)} alt="" style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover" }} />
                : <div style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--soft)" }} />}
              <span><b>{s.fullName}</b><br /><small>Primary no. {s.admissionNo}</small></span>
            </label>
          ))}
          <button type="button" disabled={busy} onClick={admit}>{busy ? "Admitting…" : "Admit " + chosen.length + " student(s)"}</button>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
