import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { doc, getDoc, getDocs, getCountFromServer, collection, query, where, writeBatch, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { BRANCHES, classOptions } from "../branches";
import { BranchBadge } from "../components";
import ScoreSheet from "./ScoreSheet";

function thumb(url) {
  return url.replace("/upload/", "/upload/f_auto,q_auto,w_100,h_100,c_fill,g_face/");
}

// branchId: fixed branch. switchable: lets the Director choose any branch.
// canRestore: shows Active / Archived view and Restore buttons. actorUid: uid for audit log.
// actions(student, { config, currentClassCode }): extra buttons for each pupil.
// onOpenCard(student, config): optional handler to view a single pupil's report card.
// renderClassTools({ students, classCode, className, config }): optional class-level tools.
// refreshKey: change this number to reload.
export default function ClassLists({ branchId: fixed, switchable, canRestore, actorUid, actions, onOpenCard, renderClassTools, refreshKey }) {
  const [branch, setBranch] = useState(fixed || "PRI_MAIN");
  const branchId = switchable ? branch : fixed;
  const section = BRANCHES[branchId].section;
  const classes = classOptions(section);
  const word = section === "primary" ? "pupil" : "student";
  const isPrimary = section === "primary";

  const [viewMode, setViewMode] = useState("active"); // "active" | "archived"
  const [counts, setCounts] = useState({});
  const [loaded, setLoaded] = useState({});
  const [config, setConfig] = useState(null);
  const [current, setCurrent] = useState(null);
  const [search, setSearch] = useState("");
  const [ticked, setTicked] = useState({});
  const [photos, setPhotos] = useState(false);
  const [newPage, setNewPage] = useState(true);
  const [printing, setPrinting] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const firstRun = useRef(true);

  const byName = (a, b) => a.fullName.localeCompare(b.fullName);
  const classId = code => branchId + "_" + code;
  const targetStatus = canRestore && viewMode === "archived" ? "archived" : "active";

  async function loadCounts(statusToCount = targetStatus) {
    const res = await Promise.all(classes.map(([code]) =>
      getCountFromServer(query(collection(db, "students"),
        where("branchId", "==", branchId), where("classId", "==", classId(code)), where("status", "==", statusToCount)))
    ));
    const map = {};
    classes.forEach(([code], i) => { map[code] = res[i].data().count; });
    setCounts(map);
  }

  async function loadClass(code, statusToLoad = targetStatus) {
    const snap = await getDocs(query(
      collection(db, "students"),
      where("branchId", "==", branchId),
      where("classId", "==", classId(code)),
      where("status", "==", statusToLoad)
    ));
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort(byName);
    setLoaded(l => ({ ...l, [code]: rows }));
  }

  // New branch or mode switch: start fresh
  useEffect(() => {
    setCurrent(null);
    setLoaded({});
    setSearch("");
    setTicked({});
    setMsg("");
    loadCounts(targetStatus).catch(() => setMsg("Could not load the class counts."));
    getDoc(doc(db, "academicConfig", "active")).then(c => setConfig(c.exists() ? c.data() : null)).catch(() => {});
  }, [branchId, targetStatus]);

  // Something changed (edit, registration, restore...): reload counts and open class
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    setLoaded({});
    loadCounts(targetStatus).catch(() => {});
    if (current) loadClass(current, targetStatus).catch(() => setMsg("Could not reload the class."));
  }, [refreshKey]);

  const groups = classes
    .map(([code, name]) => ({ code, name, count: counts[code] || 0, rows: loaded[code] || [] }))
    .filter(g => g.count > 0);
  const total = groups.reduce((n, g) => n + g.count, 0);

  async function openClass(code) {
    setCurrent(code);
    if (!loaded[code]) {
      setBusy(true);
      try { await loadClass(code, targetStatus); } catch { setMsg("Could not load the class."); }
      setBusy(false);
    }
  }

  async function restoreStudents(list, groupName) {
    if (!canRestore || !list.length) return;
    const label = groupName ? `${list.length} archived ${word}(s) in ${groupName}` : `${list.length} archived ${word}(s)`;
    if (!window.confirm(`Restore ${label} back to active?`)) return;
    setBusy(true);
    setMsg("");
    try {
      for (let i = 0; i < list.length; i += 150) {
        const batch = writeBatch(db);
        list.slice(i, i + 150).forEach(s => {
          batch.update(doc(db, "students", s.id), {
            status: "active",
            restoredAt: serverTimestamp(),
            restoredBy: actorUid || null,
            updatedAt: serverTimestamp(),
            updatedBy: actorUid || null
          });
          batch.set(doc(collection(db, "auditLogs")), {
            actorUid: actorUid || null,
            actorRole: "admission_officer",
            branchId,
            section,
            action: "student_restored",
            targetType: "student",
            targetId: s.id,
            reason: groupName ? `Restored from archived (${groupName})` : "Restored from archived",
            timestamp: serverTimestamp()
          });
        });
        await batch.commit();
      }
      const restoredIds = new Set(list.map(s => s.id));
      setTicked(prev => {
        const next = { ...prev };
        restoredIds.forEach(id => { delete next[id]; });
        return next;
      });
      setLoaded({});
      await loadCounts(targetStatus);
      if (current) await loadClass(current, targetStatus);
      setMsg(`Restored ${list.length} ${word}(s) to active.`);
    } catch (err) {
      setMsg("Could not restore. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  const q = search.trim().toLowerCase();
  const matches = s =>
    (s.fullName || "").toLowerCase().includes(q) ||
    (s.admissionNo || "").toLowerCase().includes(q);

  const viewGroup = groups.find(g => g.code === current);
  const visibleGroups = q
    ? groups.map(g => ({ ...g, rows: g.rows.filter(matches) })).filter(g => g.rows.length > 0)
    : (viewGroup ? [viewGroup] : []);

  const selectedRows = Object.values(loaded).flat().filter(s => ticked[s.id]);

  function startPrint(title, groupsToPrint) {
    if (groupsToPrint.length === 0) return setMsg("There is nothing to print.");
    setMsg("");
    setPrinting({ title, groups: groupsToPrint, photos, newPage });
    const done = () => { setPrinting(null); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    setTimeout(() => window.print(), 500);
  }

  function printThisClass() {
    if (!viewGroup) return setMsg("Choose a class first.");
    startPrint("Class list: " + viewGroup.name, [viewGroup]);
  }

  function printScoreSheet() {
    if (!viewGroup || viewGroup.rows.length === 0) return setMsg("Choose a class first.");
    setMsg("");
    setSheet({ branchId, className: viewGroup.name, students: viewGroup.rows, config, subjectName: "" });
  }

  function printSelected() {
    if (selectedRows.length === 0) return setMsg("Tick at least one " + word + " first.");
    const chosen = groups
      .map(g => ({ ...g, rows: (loaded[g.code] || []).filter(s => ticked[s.id]) }))
      .filter(g => g.rows.length > 0);
    startPrint("Selected " + word + "s", chosen);
  }

  // Reads the whole branch once, only when this button is pressed
  async function printBranch() {
    if (!window.confirm("This loads all " + total + " " + word + "s of this branch once so they can be printed. Continue?")) return;
    setBusy(true);
    setMsg("");
    try {
      const snap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId), where("status", "==", targetStatus)));
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const printGroups = classes
        .map(([code, name]) => ({ code, name, rows: all.filter(s => s.classId === classId(code)).sort(byName) }))
        .filter(g => g.rows.length > 0);
      setBusy(false);
      startPrint("Class lists: " + BRANCHES[branchId].name, printGroups);
    } catch {
      setBusy(false);
      setMsg("Could not load the branch. Check your internet and try again.");
    }
  }

  const logo = "./" + (isPrimary ? "logo-primary.png" : "logo-secondary.png");
  const cell = { border: "1px solid #888", padding: "3px 5px", fontSize: 12, textAlign: "left" };
  const ghost = { color: "var(--ink)", borderColor: "var(--line)" };

  const printArea = printing && createPortal(
    <div id="list-print-area">
      <div style={{ textAlign: "center", marginBottom: 10 }}>
        <img src={logo} alt="" style={{ height: 56, objectFit: "contain" }} onError={e => { e.currentTarget.style.display = "none"; }} />
        <div style={{ fontSize: 20, fontWeight: 700 }}>{isPrimary ? "Delight Academy" : "Delight Secondary"}</div>
        <div style={{ margin: "4px 0" }}><BranchBadge branchId={branchId} /></div>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{printing.title}</div>
        <div style={{ fontSize: 11 }}>
          {config ? config.session + " · " + config.term + " · " : ""}Printed {new Date().toLocaleDateString("en-GB")}
        </div>
      </div>
      {printing.groups.map((g, gi) => (
        <div key={g.code} style={{ breakBefore: printing.newPage && gi > 0 ? "page" : "auto", marginBottom: 14 }}>
          <div style={{ fontWeight: 700, fontSize: 14, margin: "6px 0" }}>{g.name} ({g.rows.length})</div>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={cell}>S/N</th>
                {printing.photos && <th style={cell}>Photo</th>}
                <th style={cell}>Admission no.</th>
                <th style={cell}>Name</th>
                <th style={cell}>Gender</th>
                <th style={cell}>Date of birth</th>
                <th style={cell}>Guardian</th>
                <th style={cell}>Phone</th>
              </tr>
            </thead>
            <tbody>
              {g.rows.map((s, i) => (
                <tr key={s.id} style={{ breakInside: "avoid" }}>
                  <td style={cell}>{i + 1}</td>
                  {printing.photos && (
                    <td style={cell}>
                      {s.passportUrl ? <img src={thumb(s.passportUrl)} alt="" style={{ width: 38, height: 38, objectFit: "cover" }} /> : ""}
                    </td>
                  )}
                  <td style={cell}>{s.admissionNo}</td>
                  <td style={cell}>{s.fullName}</td>
                  <td style={cell}>{s.gender}</td>
                  <td style={cell}>{s.dateOfBirth}</td>
                  <td style={cell}>{s.guardianName}</td>
                  <td style={cell}>{s.guardianPhone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <div style={{ fontSize: 12, marginTop: 8 }}>
        Total: {printing.groups.reduce((n, g) => n + g.rows.length, 0)} {word}(s)
      </div>
    </div>,
    document.body
  );

  return (
    <div className="card">
      <style>{`
        #list-print-area { display: none; }
        @page { size: A4; margin: 0; }
        @media print {
          #root { display: none !important; }
          #list-print-area { display: block; padding: 12mm; background: #fff; color: #111; font-family: Arial, sans-serif; }
        }
      `}</style>
      {printArea}
      {sheet && <ScoreSheet data={sheet} onDone={() => setSheet(null)} />}

      <h2>
        {targetStatus === "archived"
          ? `Archived ${word}s by class (${total})`
          : switchable
            ? `Classes and ${word}s (${total})`
            : `Registered ${word}s by class (${total})`}
      </h2>

      {canRestore && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0" }}>
          <button
            type="button"
            className={viewMode === "active" ? "" : "ghost"}
            style={viewMode === "active" ? {} : ghost}
            onClick={() => setViewMode("active")}
          >
            Active {word}s
          </button>
          <button
            type="button"
            className={viewMode === "archived" ? "" : "ghost"}
            style={viewMode === "archived" ? {} : ghost}
            onClick={() => setViewMode("archived")}
          >
            Archived {word}s
          </button>
        </div>
      )}

      {switchable && (
        <div className="field"><label>Branch</label>
          <select value={branch} onChange={e => setBranch(e.target.value)}>
            {Object.entries(BRANCHES).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
          </select></div>
      )}

      <div className="field">
        <label>Search by name or admission number (looks in the classes you have opened)</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            type="search"
            placeholder={"Type " + word + " name or admission number…"}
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

      {!q && (
        <>
          <p style={{ margin: "4px 0" }}>Click a class to see its {targetStatus === "archived" ? "archived " + word + "s" : word + "s"}.</p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0" }}>
            {groups.map(g => (
              <button key={g.code} type="button" className={current === g.code ? "" : "ghost"}
                style={current === g.code ? {} : ghost} onClick={() => openClass(g.code)}>{g.name} ({g.count})</button>
            ))}
          </div>
        </>
      )}

      <div className="card" style={{ background: "var(--soft)" }}>
        <b>Print / Save as PDF</b>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", margin: "8px 0" }}>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={photos} onChange={e => setPhotos(e.target.checked)} style={{ padding: 0 }} /> Include passport photos
          </label>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={newPage} onChange={e => setNewPage(e.target.checked)} style={{ padding: 0 }} /> Start each class on a new page
          </label>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {current && <button type="button" disabled={busy} onClick={printThisClass}>Print this class</button>}
          {current && targetStatus === "active" && <button type="button" disabled={busy} onClick={printScoreSheet}>Print blank score sheet</button>}
          <button type="button" disabled={busy} onClick={printSelected}>Print ticked ({selectedRows.length})</button>
          <button type="button" disabled={busy} onClick={printBranch}>Print the entire branch</button>
        </div>
        {renderClassTools && viewGroup && targetStatus === "active" && renderClassTools({ students: viewGroup.rows, classCode: viewGroup.code, className: viewGroup.name, config })}
      </div>

      {msg && <p role="status" className={msg.startsWith("Restored ") ? "" : "err"}>{msg}</p>}
      {busy && <p>Loading…</p>}
      {total === 0 && <p>{targetStatus === "archived" ? `No archived ${word}s in this branch.` : `No ${word}s registered yet.`}</p>}
      {q && visibleGroups.length === 0 && (
        <p>No match in the classes you have opened. Open the class first, then search.</p>
      )}

      {visibleGroups.map(g => {
        const tickedInGroup = g.rows.filter(s => ticked[s.id]);
        return (
          <div key={g.code} style={{ margin: "14px 0" }}>
            <h3 style={{ margin: "0 0 6px" }}>
              {g.name} ({q ? g.rows.length + " of " + g.count : g.count})
            </h3>
            <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
              <button type="button" className="ghost" style={ghost} onClick={() => {
                const t = { ...ticked };
                g.rows.forEach(s => { t[s.id] = true; });
                setTicked(t);
              }}>Tick all shown</button>
              <button type="button" className="ghost" style={ghost} onClick={() => setTicked({})}>Untick all</button>
              {canRestore && targetStatus === "archived" && g.rows.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={busy || tickedInGroup.length === 0}
                    onClick={() => restoreStudents(tickedInGroup, g.name)}
                  >
                    Restore ticked ({tickedInGroup.length})
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    style={ghost}
                    disabled={busy}
                    onClick={() => restoreStudents(g.rows, g.name)}
                  >
                    Restore entire class ({g.rows.length})
                  </button>
                </>
              )}
            </div>
            {g.rows.map(s => (
              <div key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", margin: "6px 0", flexWrap: "wrap" }}>
                <input type="checkbox" checked={!!ticked[s.id]} onChange={() => setTicked({ ...ticked, [s.id]: !ticked[s.id] })} style={{ padding: 0 }} />
                {s.passportUrl
                  ? <img src={thumb(s.passportUrl)} alt="" style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover" }} />
                  : <div style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--soft)" }} />}
                <span style={{ flex: 1, minWidth: 200 }}>
                  <b>{s.admissionNo}</b> · {s.fullName}<br />
                  <small>
                    {s.gender} · {s.guardianPhone}{s.studentAuthUid ? " · Login ✓" : ""}
                    {s.deletionReason ? ` · Archived: ${s.deletionReason}` : ""}
                  </small>
                </span>
                {canRestore && targetStatus === "archived" && (
                  <button type="button" disabled={busy} onClick={() => restoreStudents([s], g.name)}>
                    Restore
                  </button>
                )}
                {onOpenCard && targetStatus === "active" && (
                  <button type="button" className="ghost" style={ghost} onClick={() => onOpenCard(s, config)}>Report card</button>
                )}
                {actions && targetStatus === "active" && actions(s, { config, currentClassCode: g.code })}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
