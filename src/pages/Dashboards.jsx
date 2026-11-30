import { useState } from "react";
import { useAuth } from "../AuthContext";
import { Shell } from "../components";
import { BRANCHES, classOptions } from "../branches";
import { SUBJECTS } from "../subjects";
import StaffManager from "./Staff";
import StaffList from "./StaffList";
import SessionSettings from "./SessionSettings";
import ScoreEntry from "./ScoreEntry";

function Placeholder({ title, note }) {
  const { profile } = useAuth();
  return (
    <>
      <Shell branchId={profile.branchId} />
      <main className="wrap"><div className="card"><h2>{title}</h2><p>{note}</p></div></main>
    </>
  );
}

// The teacher's own subjects and classes. Pressing one opens its score sheet.
function MyClasses() {
  const { profile } = useAuth();
  const [open, setOpen] = useState(null);
  const list = profile.subjectAssignments || [];
  const classNames = Object.fromEntries(classOptions(profile.section));

  if (open) return <ScoreEntry assignment={open} onClose={() => setOpen(null)} />;

  const bySubject = {};
  list.forEach(a => {
    if (!bySubject[a.subjectId]) bySubject[a.subjectId] = [];
    bySubject[a.subjectId].push(a);
  });

  return (
    <div className="card">
      <h2>My subjects and classes</h2>
      {list.length === 0 && <p>No subjects have been assigned to you yet. Please ask the Director.</p>}
      {Object.entries(bySubject).map(([subjectId, items]) => (
        <div key={subjectId} style={{ margin: "10px 0" }}>
          <b>{SUBJECTS[subjectId] || subjectId}</b>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
            {items.map(a => (
              <button key={a.classId} type="button" onClick={() => setOpen(a)}>
                {classNames[a.classId.replace(profile.branchId + "_", "")] || a.classId}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export const Headteacher = () => <Placeholder title="Headteacher dashboard" note="Result approval and branch overview arrive later." />;
export const Principal = () => <Placeholder title="Principal dashboard" note="Result approval and branch overview arrive later." />;
export const ClassTeacher = () => <Placeholder title="Class teacher" note="Score entry for Primary arrives later." />;
export const Student = () => <Placeholder title="Student / Parent" note="Fees, receipts and report cards arrive later." />;

export function SubjectTeacher() {
  const { profile } = useAuth();
  return (
    <>
      <Shell branchId={profile.branchId} />
      <main className="wrap"><MyClasses /></main>
    </>
  );
}

export function FormMaster() {
  const { profile } = useAuth();
  const classNames = Object.fromEntries(classOptions(profile.section));
  const myClass = profile.formClassId ? classNames[profile.formClassId.replace(profile.branchId + "_", "")] : null;
  return (
    <>
      <Shell branchId={profile.branchId} />
      <main className="wrap">
        <div className="card">
          <h2>Form master{myClass ? " · " + myClass : ""}</h2>
          <p>Attendance and remarks arrive later.</p>
        </div>
        {(profile.subjectAssignments || []).length > 0 && <MyClasses />}
      </main>
    </>
  );
}

// The real pages live in their own files
export { default as Admissions } from "./Admissions";
export { default as Cashier } from "./Cashier";

export function Director() {
  const [scope, setScope] = useState("all");
  const section = BRANCHES[scope] ? BRANCHES[scope].section : scope;
  const theme = section === "all" ? "director" : section;
  return (
    <div data-theme={theme}>
      <Shell branchId={BRANCHES[scope] ? scope : "all"}>
        <label htmlFor="sw" style={{ fontSize: ".8rem" }}>View</label>
        <select id="sw" value={scope} onChange={e => setScope(e.target.value)}>
          <option value="all">Whole school</option>
          <option value="primary">All Primary</option>
          <option value="secondary">All Secondary</option>
          {Object.entries(BRANCHES).map(([id, b]) => <option key={id} value={id}>{id} · {b.name}</option>)}
        </select>
      </Shell>
      <main className="wrap">
        <div className="card"><h2>Director overview</h2><p>Revenue, debtors and audit logs arrive later.</p></div>
        <SessionSettings />
        <StaffManager />
        <StaffList />
      </main>
    </div>
  );
}
