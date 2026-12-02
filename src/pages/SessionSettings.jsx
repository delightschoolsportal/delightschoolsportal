import { useEffect, useState } from "react";
import { doc, getDoc, setDoc, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase";

const TERMS = ["First Term", "Second Term", "Third Term"];

export default function SessionSettings() {
  const [session, setSession] = useState("");
  const [term, setTerm] = useState(TERMS[0]);
  const [current, setCurrent] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const snap = await getDoc(doc(db, "academicConfig", "active"));
    if (snap.exists()) {
      setCurrent(snap.data());
      setSession(snap.data().session);
      setTerm(snap.data().term);
    }
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the current session.")); }, []);

  async function save(e) {
    e.preventDefault();
    setMsg("");
    if (!/^20\d\d\/20\d\d$/.test(session.trim())) {
      return setMsg("Write the session like this: 2026/2027");
    }
    if (!window.confirm("Make " + session.trim() + " " + term + " the current term for the whole school?")) return;
    setBusy(true);
    try {
      // merge: true keeps the other settings (such as the score maximums) as they are
      await setDoc(doc(db, "academicConfig", "active"), {
        session: session.trim(), term: term, updatedBy: auth.currentUser.uid, updatedAt: serverTimestamp()
      }, { merge: true });
      await addDoc(collection(db, "auditLogs"), {
        actorUid: auth.currentUser.uid, actorRole: "director", branchId: "all", section: "all",
        action: "term_set", targetType: "academicConfig", targetId: "active",
        reason: session.trim() + " " + term, timestamp: serverTimestamp()
      });
      setMsg("Saved.");
      await load();
    } catch (err) {
      setMsg("Not saved (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>Current session and term</h2>
      <p>{current ? <>Now: <b>{current.session} · {current.term}</b></> : "Not set yet."}</p>
      <div className="field"><label>Session (for example 2026/2027)</label>
        <input required value={session} onChange={e => setSession(e.target.value)} /></div>
      <div className="field"><label>Term</label>
        <select value={term} onChange={e => setTerm(e.target.value)}>
          {TERMS.map(t => <option key={t}>{t}</option>)}
        </select></div>
      <button disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}
