import { useState } from "react";
import { useAuth } from "../AuthContext";
import { Shell } from "../components";
import { BRANCHES, classOptions } from "../branches";
import { SUBJECTS, subjectsForClass } from "../subjects";
import StaffManager from "./Staff";
import StaffList from "./StaffList";
import SessionSettings from "./SessionSettings";
import ScoreSettings from "./ScoreSettings";
import ScoreLock from "./ScoreLock";
import ScoreEntry from "./ScoreEntry";
import ClassRecords from "./ClassRecords";
import ClassLists from "./ClassLists";
import FeeReport from "./FeeReport";
import DirectorOverview from "./DirectorOverview";
import HeadReview from "./HeadReview";

// A secondary teacher's own subjects and classes. Pressing one opens its score sheet.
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

// Headteacher (Primary) and Principal (Secondary): score lock, review and approval, class lists, fee report
function HeadPage() {
  const { profile } = useAuth();
  return (
    <>
      <Shell branchId={profile.branchId} />
      <main className="wrap">
        <ScoreLock />
        <HeadReview />
        <ClassLists branchId={profile.branchId} />
        <FeeReport branchId={profile.branchId} />
      </main>
    </>
  );
}
export const Headteacher = HeadPage;
export const Principal = HeadPage;

// Primary class teacher: all the subjects for their own class, then attendance, ratings and remarks
export function ClassTeacher() {
  const { profile } = useAuth();
  const [open, setOpen] = useState(null);
  const classId = profile.formClassId;
  const classCode = classId ? classId.replace(profile.branchId + "_", "") : null;
  const className = classCode ? Object.fromEntries(classOptions(profile.section))[classCode] : null;
  const subjects = classCode ? subjectsForClass(classCode) : [];

  return (
    <>
      <Shell branchId={profile.branchId} />
      <main className="wrap">
        {open ? (
          <ScoreEntry assignment={{ classId, subjectId: open }} onClose={() => setOpen(null)} />
        ) : (
          <>
            <div className="card">
              <h2>Class teacher{className ? " · " + className : ""}</h2>
              {!classId && <p>No class has been assigned to you yet. Please ask the Director.</p>}
              {subjects.length > 0 && <p>Choose a subject to enter scores:</p>}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {subjects.map(([code, name]) => (
                  <button key={code} type="button" onClick={() => setOpen(code)}>{name}</button>
                ))}
              </div>
            </div>
            {classId && <ClassRecords classId={classId} />}
          </>
        )}
      </main>
    </>
  );
}

export function SubjectTeacher() {
  const { profile } = useAuth();
  return (
    <>
      <Shell branchId={profile.branchId} />
      <main className="wrap"><MyClasses /></main>
    </>
  );
}

// Secondary form master: attendance, ratings and remarks for their class, plus any subjects they teach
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
          {!profile.formClassId && <p>No class has been assigned to you yet. Please ask the Director.</p>}
        </div>
        {profile.formClassId && <ClassRecords classId={profile.formClassId} />}
        {(profile.subjectAssignments || []).length > 0 && <MyClasses />}
      </main>
    </>
  );
}

// The real pages live in their own files
export { default as Admissions } from "./Admissions";
export { default as Cashier } from "./Cashier";
export { default as Student } from "./StudentHome";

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
        <DirectorOverview />
        <FeeReport switchable />
        <ClassLists switchable />
        <SessionSettings />
        <ScoreSettings />
        <StaffManager />
        <StaffList />
      </main>
    </div>
  );
}
