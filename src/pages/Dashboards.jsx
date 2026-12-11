import { useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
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

// Lets Headteacher, Principal, or Exam Officer enter/edit scores for any class and subject in their branch
function HeadScoreCover({ branchId, section }) {
  const classes = classOptions(section);
  const [classCode, setClassCode] = useState(classes[0] ? classes[0][0] : "");
  const [subjectId, setSubjectId] = useState("");
  const [openAssignment, setOpenAssignment] = useState(null);

  const subjects = classCode ? subjectsForClass(classCode, branchId) : [];
  const activeSubjectId = subjects.some(([code]) => code === subjectId)
    ? subjectId
    : (subjects[0] ? subjects[0][0] : "");

  if (openAssignment) {
    return <ScoreEntry assignment={openAssignment} onClose={() => setOpenAssignment(null)} />;
  }

  return (
    <div className="card">
      <h2>Emergency / cover score entry</h2>
      <p>Use this when a class or subject teacher cannot upload scores due to illness or another issue.</p>
      <div className="field">
        <label>Class</label>
        <select
          value={classCode}
          onChange={e => {
            const nextCode = e.target.value;
            setClassCode(nextCode);
            const nextSubs = subjectsForClass(nextCode, branchId);
            setSubjectId(nextSubs[0] ? nextSubs[0][0] : "");
          }}
        >
          {classes.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </div>
      <div className="field">
        <label>Subject</label>
        <select value={activeSubjectId} onChange={e => setSubjectId(e.target.value)}>
          {subjects.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </div>
      <button
        type="button"
        disabled={!classCode || !activeSubjectId}
        onClick={() => setOpenAssignment({ classId: branchId + "_" + classCode, subjectId: activeSubjectId })}
      >
        Open score sheet
      </button>
    </div>
  );
}

// Shows uploaded and not-uploaded subject scores by class for the current session/term
function ScoreUploadStatus({ branchId, section }) {
  const [config, setConfig] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setMsg("");
      try {
        const cfgSnap = await getDoc(doc(db, "academicConfig", "active"));
        if (!cfgSnap.exists()) {
          if (!cancelled) {
            setMsg("The Director has not set the current session and term yet.");
            setLoading(false);
          }
          return;
        }
        const cfg = cfgSnap.data();

        const [studentsSnap, scoresSnap] = await Promise.all([
          getDocs(query(collection(db, "students"), where("branchId", "==", branchId))),
          getDocs(query(
            collection(db, "scores"),
            where("branchId", "==", branchId),
            where("session", "==", cfg.session),
            where("term", "==", cfg.term)
          ))
        ]);

        const activeStudents = studentsSnap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(s => s.status === "active");

        const studentCountByClass = {};
        activeStudents.forEach(s => {
          studentCountByClass[s.classId] = (studentCountByClass[s.classId] || 0) + 1;
        });

        const scoreCountByClassSubject = {};
        scoresSnap.docs.forEach(d => {
          const data = d.data();
          const key = data.classId + "__" + data.subjectId;
          scoreCountByClassSubject[key] = (scoreCountByClassSubject[key] || 0) + 1;
        });

        const built = classOptions(section).map(([code, name]) => {
          const classId = branchId + "_" + code;
          const totalStudents = studentCountByClass[classId] || 0;
          const classSubjects = subjectsForClass(code, branchId);
          const uploaded = [];
          const notUploaded = [];

          classSubjects.forEach(([subCode, subName]) => {
            const count = scoreCountByClassSubject[classId + "__" + subCode] || 0;
            const label = SUBJECTS[subCode] || subName;
            if (count > 0) {
              uploaded.push(`${label} (${count}${totalStudents ? "/" + totalStudents : ""})`);
            } else {
              notUploaded.push(label);
            }
          });

          return { classId, name, totalStudents, uploaded, notUploaded };
        });

        if (!cancelled) {
          setConfig(cfg);
          setRows(built);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setMsg("Could not load score upload status (" + (err.code || err.message) + ").");
          setLoading(false);
        }
      }
    }
    load();
    return () => { cancelled = true; };
  }, [branchId, section]);

  if (loading) return <div className="card"><p>Loading score upload status…</p></div>;
  if (msg) return <div className="card"><p role="alert" className="err">{msg}</p></div>;

  return (
    <div className="card">
      {config && <p><b>Session:</b> {config.session} · <b>Term:</b> {config.term}</p>}
      {rows.map(r => (
        <div key={r.classId} style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <b>{r.name}</b>
            <small>{r.totalStudents} active {r.totalStudents === 1 ? "student" : "students"} · {r.uploaded.length} of {r.uploaded.length + r.notUploaded.length} subjects uploaded</small>
          </div>
          <p style={{ margin: "6px 0 2px", fontSize: ".92rem" }}>
            <b>Uploaded:</b> {r.uploaded.length ? r.uploaded.join(", ") : "None yet"}
          </p>
          <p style={{ margin: "2px 0", fontSize: ".92rem", color: r.notUploaded.length ? "var(--err, #b42318)" : "inherit" }}>
            <b>Not uploaded:</b> {r.notUploaded.length ? r.notUploaded.join(", ") : "All subjects uploaded"}
          </p>
        </div>
      ))}
    </div>
  );
}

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

// Headteacher (Primary), Principal (Secondary), and Exam Officer (Secondary)
function HeadPage() {
  const { profile } = useAuth();
  const isExamOfficer = profile.role === "exam_officer";
  return (
    <>
      <Shell branchId={profile.branchId} />
      <main className="wrap">
        <Section title="Results review and approval" subtitle="Remarks, approval and class positions">
          <HeadReview />
        </Section>
        <Section title="Emergency / cover score entry" subtitle="Enter or update scores when a teacher is unavailable">
          <HeadScoreCover branchId={profile.branchId} section={profile.section} />
        </Section>
        {isExamOfficer && (
          <Section title="Score upload status" subtitle="Uploaded and missing subject scores by class">
            <ScoreUploadStatus branchId={profile.branchId} section={profile.section} />
          </Section>
        )}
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
        {!isExamOfficer && (
          <Section title="Fee report by class" subtitle="Debtors, part paid and fully paid">
            <FeeReport branchId={profile.branchId} />
          </Section>
        )}
      </main>
    </>
  );
}
export const Headteacher = HeadPage;
export const Principal = HeadPage;
export const ExamOfficer = HeadPage;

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

// Secondary form master: attendance, ratings and remarks for their classes, plus any subjects they teach
export function FormMaster() {
  const { profile } = useAuth();
  const classNames = Object.fromEntries(classOptions(profile.section));
  const formClassIds = Array.isArray(profile.formClassIds) && profile.formClassIds.length
    ? profile.formClassIds
    : (profile.formClassId ? [profile.formClassId] : []);
  const myClassLabels = formClassIds
    .map(cid => classNames[cid.replace(profile.branchId + "_", "")] || cid)
    .join(", ");

  return (
    <>
      <Shell branchId={profile.branchId} />
      <main className="wrap">
        <div className="card">
          <h2>Form master{myClassLabels ? " · " + myClassLabels : ""}</h2>
          {formClassIds.length === 0 && <p>No class has been assigned to you yet. Please ask the Director.</p>}
        </div>
        {(profile.subjectAssignments || []).length > 0 && <MyClasses />}
        {formClassIds.map(cid => {
          const label = classNames[cid.replace(profile.branchId + "_", "")] || cid;
          return (
            <Section
              key={cid}
              title={`Attendance, ratings and remarks · ${label}`}
              subtitle={`For each student in ${label}`}
            >
              <ClassRecords classId={cid} />
            </Section>
          );
        })}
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
        <Section title="Overview" subtitle="Money by branch and recent activity">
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
