import { useEffect, useState } from "react";
import { doc, getDoc, setDoc, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { periodKey } from "../fees";

export default function ScoreLock() {
  const { profile } = useAuth();
  const { branchId, section, uid, role } = profile;
  const [config, setConfig] = useState(null);
  const [locked, setLocked] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const lockId = config ? branchId + "_" + periodKey(config.session, config.term) : null;

  async function load() {
    const cfgSnap = await getDoc(doc(db, "academicConfig", "active"));
    if (!cfgSnap.exists()) return setMsg("The Director has not set the current session and term yet.");
    const cfg = cfgSnap.data();
    setConfig(cfg);
    const l = await getDoc(doc(db, "scoreLocks", branchId + "_" + periodKey(cfg.session, cfg.term)));
    setLocked(l.exists() && l.data().locked === true);
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the lock status.")); }, []);

  async function change() {
    const next = !locked;
    const text = next
      ? "Lock score entry for this branch? No teacher will be able to save or change scores for this term."
      : "Unlock score entry for this branch? Teachers will be able to change scores again.";
    if (!window.confirm(text)) return;
    setBusy(true);
    setMsg("");
    try {
      await setDoc(doc(db, "scoreLocks", lockId), {
        branchId, section, session: config.session, term: config.term,
        locked: next, byUid: uid, updatedAt: serverTimestamp()
      });
      await addDoc(collection(db, "auditLogs"), {
        actorUid: uid, actorRole: role, branchId, section,
        action: next ? "scores_locked" : "scores_unlocked", targetType: "scoreLock", targetId: lockId,
        reason: config.session + " " + config.term, timestamp: serverTimestamp()
      });
      setLocked(next);
      setMsg(next ? "Score entry is now locked." : "Score entry is now open.");
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>Score entry lock</h2>
      {config && <p>{config.session} · {config.term}</p>}
      <p>Teachers in this branch can currently: <b>{locked ? "NOT change scores (locked)" : "enter and change scores (open)"}</b></p>
      <button disabled={busy || !config} style={locked ? {} : { background: "#a4262c", borderColor: "#a4262c" }} onClick={change}>
        {locked ? "Unlock score entry" : "Lock score entry"}
      </button>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
