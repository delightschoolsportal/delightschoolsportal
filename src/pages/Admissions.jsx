import { useEffect, useState } from "react";
import { doc, runTransaction, collection, query, where, getDocs, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { Shell } from "../components";
import { classOptions, admissionNo } from "../branches";

export default function Admissions() {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const classes = classOptions(section);
  const classNames = Object.fromEntries(classes);

  const blank = { fullName: "", gender: "Male", dateOfBirth: "", classCode: classes[0][0], guardianName: "", guardianPhone: "" };
  const [f, setF] = useState(blank);
  const [list, setList] = useState([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const word = section === "primary" ? "pupil" : "student";

  async function load() {
    const snap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId)));
    const rows = snap.docs.map(d => d.data()).filter(s => s.status === "active");
    rows.sort((a, b) => a.admissionNo.localeCompare(b.admissionNo));
    setList(rows);
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the list.")); }, []);

  async function register(e) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const year = new Date().getFullYear();
    const seqId = branchId + "_" + section + "_" + year;
    try {
      // One safe step: take the next number and save the pupil together
      const number = await runTransaction(db, async tx => {
        const seqRef = doc(db, "admissionSequences", seqId);
        const seq = await tx.get(seqRef);
        const n = (seq.exists() ? seq.data().lastNumber : 0) + 1;
        const admNo = admissionNo(branchId, year, n);
        const studentId = seqId + "_" + n;

        tx.set(seqRef, { lastNumber: n });
        tx.set(doc(db, "students", studentId), {
          admissionNo: admNo,
          admissionSeq: n,
          fullName: f.fullName.trim(),
          gender: f.gender,
          dateOfBirth: f.dateOfBirth,
          section: section,
          branchId: branchId,
          classId: branchId + "_" + f.classCode,
          guardianName: f.guardianName.trim(),
          guardianPhone: f.guardianPhone.trim(),
          passportUrl: null,
          passportPublicId: null,
          studentAuthUid: null,
          status: "active",
          createdAt: serverTimestamp(),
          createdBy: uid,
          updatedAt: serverTimestamp(),
          updatedBy: uid
        });
        tx.set(doc(collection(db, "auditLogs")), {
          actorUid: uid, actorRole: "admission_officer", branchId: branchId, section: section,
          action: "student_registered", targetType: "student", targetId: studentId, reason: admNo, timestamp: serverTimestamp()
        });
        return admNo;
      });
      setMsg("Registered. Admission number: " + number);
      setF(blank);
      await load();
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  return (
    <>
      <Shell branchId={branchId} />
      <main className="wrap">
        <form className="card" onSubmit={register}>
          <h2>Register a new {word}</h2>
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
          <button disabled={busy}>{busy ? "Saving…" : "Register"}</button>
          {msg && <p role="status">{msg}</p>}
        </form>

        <div className="card">
          <h2>Registered ({list.length})</h2>
          {list.length === 0 && <p>No {word}s registered yet.</p>}
          {list.map(s => (
            <p key={s.admissionNo} style={{ margin: "4px 0" }}>
              <b>{s.admissionNo}</b> · {s.fullName} · {classNames[s.classId.replace(branchId + "_", "")] || s.classId}
            </p>
          ))}
        </div>
      </main>
    </>
  );
}
