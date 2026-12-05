import { useEffect, useState } from "react";
import { collection, getDocs, doc, writeBatch, serverTimestamp } from "firebase/firestore";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth, db } from "../firebase";
import { BRANCHES, ROLE_TITLES, STAFF_ROLES } from "../branches";
import StaffEditor from "./StaffEditor";

export default function StaffList() {
  const [staff, setStaff] = useState([]);
  const [branch, setBranch] = useState("all");
  const [role, setRole] = useState("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const snap = await getDocs(collection(db, "users"));
    const rows = snap.docs.map(d => ({ uid: d.id, ...d.data() }));
    rows.sort((a, b) => (a.branchId + a.fullName).localeCompare(b.branchId + b.fullName));
    setStaff(rows);
  }

  useEffect(() => { load().catch(() => setMsg("Could not load the staff list.")); }, []);

  async function changeStatus(u) {
    const next = u.accountStatus === "active" ? "disabled" : "active";
    const words = next === "disabled" ? "Deactivate " : "Reactivate ";
    if (!window.confirm(words + u.fullName + "?")) return;
    setBusy(true);
    setMsg("");
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "users", u.uid), { accountStatus: next });
      batch.set(doc(collection(db, "auditLogs")), {
        actorUid: auth.currentUser.uid, actorRole: "director", branchId: u.branchId, section: u.section,
        action: next === "disabled" ? "staff_deactivated" : "staff_reactivated",
        targetType: "user", targetId: u.uid, reason: u.fullName, timestamp: serverTimestamp()
      });
      await batch.commit();
      setMsg(u.fullName + (next === "disabled" ? " has been deactivated." : " has been reactivated."));
      await load();
    } catch (err) {
      setMsg("Not saved (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  async function resetPassword(u) {
    const email = window.prompt("Type " + u.fullName + "'s email address to send a password reset link:");
    if (!email) return;
    setBusy(true);
    setMsg("");
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setMsg("If that email belongs to an account, a reset link has been sent to it.");
    } catch (err) {
      setMsg("Could not send the email (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  function closeEditor(changed) {
    setEditing(null);
    if (changed) {
      setMsg("Changes saved.");
      load().catch(() => {});
    }
  }

  const shown = staff.filter(u => {
    if (branch !== "all" && u.branchId !== branch) return false;
    if (role !== "all" && u.role !== role) return false;
    return !q.trim() || u.fullName.toLowerCase().includes(q.trim().toLowerCase());
  });

  const ghost = { color: "var(--ink)", borderColor: "var(--line)" };

  return (
    <div className="card">
      {editing && <StaffEditor user={editing} onClose={closeEditor} />}

      <h2>Staff ({shown.length})</h2>
      <div className="field"><label>Search by name</label>
        <input value={q} onChange={e => setQ(e.target.value)} /></div>
      <div className="field"><label>Branch</label>
        <select value={branch} onChange={e => setBranch(e.target.value)}>
          <option value="all">All branches</option>
          {Object.entries(BRANCHES).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
        </select></div>
      <div className="field"><label>Role</label>
        <select value={role} onChange={e => setRole(e.target.value)}>
          <option value="all">All roles</option>
          {Object.entries(ROLE_TITLES).filter(([r]) => r !== "student" && r !== "parent").map(([r, name]) => <option key={r} value={r}>{name}</option>)}
        </select></div>
      {msg && <p role="status">{msg}</p>}
      {shown.length === 0 && <p>No staff found.</p>}

      {shown.map(u => {
        const isMe = u.uid === auth.currentUser.uid;
        const off = u.accountStatus !== "active";
        const teaches = u.subjectAssignments ? u.subjectAssignments.length : 0;
        const canEdit = !isMe && !!STAFF_ROLES[u.role];
        return (
          <div key={u.uid} style={{ display: "flex", gap: 10, alignItems: "center", margin: "10px 0", flexWrap: "wrap", opacity: off ? 0.6 : 1 }}>
            <span style={{ flex: 1, minWidth: 220 }}>
              <b>{u.fullName}</b> · {ROLE_TITLES[u.role] || u.role}<br />
              <small>
                {BRANCHES[u.branchId] ? BRANCHES[u.branchId].name : "All branches"}
                {u.formClassId ? " · Class " + u.formClassId.replace(u.branchId + "_", "") : ""}
                {teaches ? " · " + teaches + " class-subject entries" : ""}
                {off ? " · DEACTIVATED" : ""}
              </small>
            </span>
            {!isMe && u.role !== "director" && (
              <>
                {canEdit && <button type="button" className="ghost" style={ghost} disabled={busy} onClick={() => { setEditing(u); window.scrollTo(0, 0); }}>Edit</button>}
                <button type="button" className="ghost" style={ghost} disabled={busy} onClick={() => resetPassword(u)}>Reset password</button>
                <button type="button" disabled={busy} style={off ? {} : { background: "#a4262c", borderColor: "#a4262c" }} onClick={() => changeStatus(u)}>
                  {off ? "Reactivate" : "Deactivate"}
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
