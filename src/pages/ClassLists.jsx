import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { doc, getDoc, getDocs, collection, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { BRANCHES, classOptions } from "../branches";
import { BranchBadge } from "../components";

function thumb(url) {
  return url.replace("/upload/", "/upload/f_auto,q_auto,w_100,h_100,c_fill,g_face/");
}

// branchId: fixed branch. switchable: lets the Director choose any branch.
// actions(student): extra buttons for each pupil (the Admission Officer's Edit and Create login).
// refreshKey: change this number to make the list load again.
export default function ClassLists({ branchId: fixed, switchable, actions, refreshKey }) {
  const [branch, setBranch] = useState(fixed || "PRI_MAIN");
  const branchId = switchable ? branch : fixed;
  const section = BRANCHES[branchId].section;
  const classes = classOptions(section);
  const classNames = Object.fromEntries(classes);
  const word = section === "primary" ? "pupil" : "student";
  const isPrimary = section === "primary";

  const [students, setStudents] = useState([]);
  const [config, setConfig] = useState(null);
  const [current, setCurrent] = useState("ALL");
  const [ticked, setTicked] = useState({});
  const [photos, setPhotos] = useState(false);
  const [newPage, setNewPage] = useState(true);
  const [printing, setPrinting] = useState(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setCurrent("ALL");
    setTicked({});
    setMsg("");
    async function load() {
      const snap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId)));
      setStudents(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.status === "active"));
      const c = await getDoc(doc(db, "academicConfig", "active"));
      setConfig(c.exists() ? c.data() : null);
    }
    load().catch(() => setMsg("Could not load the lists."));
  }, [branchId, refreshKey]);

  const byName = (a, b) => a.fullName.localeCompare(b.fullName);

  // One group per class that has pupils, in class order
  const groups = classes
    .map(([code, name]) => ({
      code, name,
      rows: students.filter(s => s.classId === branchId + "_" + code).sort(byName)
    }))
    .filter(g => g.rows.length > 0);

  const viewGroups = current === "ALL" ? groups : groups.filter(g => g.code === current);
  const selectedRows = students.filter(s => ticked[s.id]);

  function tickAllInView() {
    const t = { ...ticked };
    viewGroups.forEach(g => g.rows.forEach(s => { t[s.id] = true; }));
    setTicked(t);
  }

  function startPrint(title, groupsToPrint) {
    if (groupsToPrint.length === 0) return setMsg("There is nothing to print.");
    setMsg("");
    setPrinting({ title, groups: groupsToPrint, photos, newPage });
    const done = () => { setPrinting(null); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    setTimeout(() => window.print(), 500);
  }

  function printThisClass() {
    const g = groups.find(x => x.code === current);
    if (!g) return setMsg("Choose a class first.");
    startPrint("Class list: " + g.name, [g]);
  }

  function printSelected() {
    if (selectedRows.length === 0) return setMsg("Tick at least one " + word + " first.");
    const chosen = groups
      .map(g => ({ ...g, rows: g.rows.filter(s => ticked[s.id]) }))
      .filter(g => g.rows.length > 0);
    startPrint("Selected " + word + "s", chosen);
  }

  function printBranch() {
    startPrint("Class lists: " + BRANCHES[branchId].name, groups);
  }

  const logo = "./" + (isPrimary ? "logo-primary.png" : "logo-secondary.png");
  const cell = { border: "1px solid #888", padding: "3px 5px", fontSize: 12, textAlign: "left" };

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

      <h2>{switchable ? "Classes and " + word + "s" : "Registered " + word + "s by class"} ({students.length})</h2>

      {switchable && (
        <div className="field"><label>Branch</label>
          <select value={branch} onChange={e => setBranch(e.target.value)}>
            {Object.entries(BRANCHES).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
          </select></div>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0" }}>
        <button type="button" className={current === "ALL" ? "" : "ghost"}
          style={current === "ALL" ? {} : { color: "var(--ink)", borderColor: "var(--line)" }}
          onClick={() => setCurrent("ALL")}>All classes ({students.length})</button>
        {groups.map(g => (
          <button key={g.code} type="button" className={current === g.code ? "" : "ghost"}
            style={current === g.code ? {} : { color: "var(--ink)", borderColor: "var(--line)" }}
            onClick={() => setCurrent(g.code)}>{g.name} ({g.rows.length})</button>
        ))}
      </div>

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
          {current !== "ALL" && <button type="button" onClick={printThisClass}>Print this class</button>}
          <button type="button" onClick={printSelected}>Print ticked ({selectedRows.length})</button>
          <button type="button" onClick={printBranch}>Print the entire branch</button>
        </div>
      </div>

      {msg && <p role="status" className="err">{msg}</p>}

      {viewGroups.length > 0 && (
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={tickAllInView}>Tick all shown</button>
          <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={() => setTicked({})}>Untick all</button>
        </div>
      )}

      {students.length === 0 && <p>No {word}s registered yet.</p>}

      {viewGroups.map(g => (
        <div key={g.code} style={{ margin: "14px 0" }}>
          <h3 style={{ margin: "0 0 6px" }}>{g.name} ({g.rows.length})</h3>
          {g.rows.map(s => (
            <div key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", margin: "6px 0", flexWrap: "wrap" }}>
              <input type="checkbox" checked={!!ticked[s.id]} onChange={() => setTicked({ ...ticked, [s.id]: !ticked[s.id] })} style={{ padding: 0 }} />
              {s.passportUrl
                ? <img src={thumb(s.passportUrl)} alt="" style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover" }} />
                : <div style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--soft)" }} />}
              <span style={{ flex: 1, minWidth: 200 }}>
                <b>{s.admissionNo}</b> · {s.fullName}<br />
                <small>{s.gender} · {s.guardianPhone}{s.studentAuthUid ? " · Login ✓" : ""}</small>
              </span>
              {actions && actions(s)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
