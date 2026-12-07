import { useState } from "react";
import { useAuth } from "../AuthContext";
import { Shell } from "../components";
import { BRANCHES, classOptions } from "../branches";
import { SUBJECTS, subjectsForClass } from "../subjects";
import Section from "./Section";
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

// Headteacher (Primary) and Principal (Secondary)
function HeadPage() {
  const { profile } = useAuth();
  return (
    <>
      <Shell branchId={profile.branchId} />
      <main className="wrap">
        <Section title="Results review and approval" subtitle="Remarks, approval and class positions" defaultOpen>
          <HeadReview />
        </Section>
        <Section title="Score entry lock" subtitle="Lock or unlock score entry for this branch">
          <ScoreLock />
        </Section>
        <Section title="Classes and pupils" subtitle="Class lists and printing">
          <ClassLists branchId={profile.branchId} />
        </Section>
                <Section title="Add a teacher" subtitle="Create a login for a teacher at this branch">
          <StaffManager
            branchLock={profile.branchId}
            roles={profile.role === "headteacher" ? ["primary_class_teacher"] : ["secondary_subject_teacher", "secondary_form_master"]}
            actorRole={profile.role}
          />
        </Section>
        <Section title="Fee report by class" subtitle="Debtors, part paid and fully paid">
          <FeeReport branchId={profile.branchId} />
        </Section>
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
  const subjects = classCode ? subjectsForClass(classCode, profile.branchId) : [];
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
            {classId && (
              <Section title="Attendance, ratings and remarks" subtitle="For each pupil in your class">
                <ClassRecords classId={classId} />
              </Section>
            )}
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
        {(profile.subjectAssignments || []).length > 0 && <MyClasses />}
        {profile.formClassId && (
          <Section title="Attendance, ratings and remarks" subtitle="For each student in your class" defaultOpen>
            <ClassRecords classId={profile.formClassId} />
          </Section>
        )}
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
        <Section title="Overview" subtitle="Money by branch and recent activity" defaultOpen>
          <DirectorOverview />
        </Section>
        <Section title="Fee report by class" subtitle="Debtors, part paid and fully paid, with printing">
          <FeeReport switchable />
        </Section>
        <Section title="Classes and pupils" subtitle="Class lists and printing for any branch">
          <ClassLists switchable />
        </Section>
        <Section title="Staff" subtitle="Staff list, deactivate and reset passwords">
          <StaffList />
        </Section>
        <Section title="Create a staff account">
          <StaffManager />
        </Section>
        <Section title="Session and term" subtitle="Which term the whole school is working in">
          <SessionSettings />
        </Section>
        <Section title="Score settings" subtitle="Maximum marks, and lock all score entry">
          <ScoreSettings />
        </Section>
      </main>
    </div>
  );
}
