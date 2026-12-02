import { useEffect, useState } from "react";
import { doc, getDoc, setDoc, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase";
import { componentsFor } from "../grading";

export default function ScoreSettings() {
  const [config, setConfig] = useState(null);
  const [sec, setSec] = useState({});
  const [pri, setPri] = useState({});
  const [lockAll, setLockAll] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const snap = await getDoc(doc(db, "academicConfig", "active"));
    if (!snap.exists()) return setMsg("Please set the current session and term first.");
    const cfg = snap.data();
    setConfig(cfg);
    const s = {};
    componentsFor(cfg, "secondary").forEach(p => { s[p.key] = String(p.max); });
    const p = {};
    componentsFor(cfg, "primary").forEach(x => { p[x.key] = String(x.max); });
    setSec(s);
    setPri(p);
    setLockAll(cfg.scoreWindowLocked === true);
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the settings.")); }, []);

  const secParts = componentsFor(config, "secondary");
  const priParts = componentsFor(config, "primary");
  const total = (parts, values) => parts.reduce((t, p) => t + (Number(values[p.key]) || 0), 0);

  async function save(e) {
    e.preventDefault();
    setMsg("");
    const clean = {};
    for (const p of secParts) {
      const n = Number(sec[p.key]);
      if (!Number.isInteger(n) || n < 0) return setMsg("Check the Secondary " + p.label + " maximum.");
      clean[p.key] = n;
    }
    for (const p of priParts) {
      const n = Number(pri[p.key]);
      if (!Number.isInteger(n) || n < 0) return setMsg("Check the Primary " + p.label + " maximum.");
      clean["p_" + p.key] = n;
    }
    if (total(secParts, sec) !== 100) return setMsg("The Secondary maximums must add up to 100. They add up to " + total(secParts, sec) + ".");
    if (total(priParts, pri) !== 100) return setMsg("The Primary maximums must add up to 100. They add up to " + total(priParts, pri) + ".");
    if (!window.confirm("Save these settings? They apply to new score entries only. Scores already saved are not changed.")) return;
    setBusy(true);
    try {
      await setDoc(doc(db, "academicConfig", "active"), {
        componentMax: clean, scoreWindowLocked: lockAll, settingsUpdatedBy: auth.currentUser.uid, updatedAt: serverTimestamp()
      }, { merge: true });
      await addDoc(collection(db, "auditLogs"), {
        actorUid: auth.currentUser.uid, actorRole: "director", branchId: "all", section: "all",
        action: "score_settings_changed", targetType: "academicConfig", targetId: "active",
        reason: JSON.stringify(clean) + (lockAll ? " · all score entry locked" : ""), timestamp: serverTimestamp()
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
      <h2>Score settings</h2>

      <h3>Secondary (must add up to 100)</h3>
      {secParts.map(p => (
        <div className="field" key={p.key}><label>{p.label}</label>
          <input inputMode="numeric" value={sec[p.key] === undefined ? "" : sec[p.key]}
            onChange={e => setSec({ ...sec, [p.key]: e.target.value.replace(/[^0-9]/g, "") })} /></div>
      ))}
      <p>Total: <b>{total(secParts, sec)}</b></p>

      <h3>Primary (must add up to 100)</h3>
      {priParts.map(p => (
        <div className="field" key={p.key}><label>{p.label}</label>
          <input inputMode="numeric" value={pri[p.key] === undefined ? "" : pri[p.key]}
            onChange={e => setPri({ ...pri, [p.key]: e.target.value.replace(/[^0-9]/g, "") })} /></div>
      ))}
      <p>Total: <b>{total(priParts, pri)}</b></p>

      <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "10px 0" }}>
        <input type="checkbox" checked={lockAll} onChange={e => setLockAll(e.target.checked)} style={{ padding: 0 }} />
        Lock all score entry in the whole school
      </label>

      <button disabled={busy || !config}>{busy ? "Saving…" : "Save settings"}</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}
