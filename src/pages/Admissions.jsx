import { useState } from "react";
import { doc, runTransaction, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { Shell } from "../components";
import { classOptions, admissionNo } from "../branches";
import Section from "./Section";
import StudentEditor from "./StudentEditor";
import StudentLogin from "./StudentLogin";
import BulkRegister from "./BulkRegister";
import Incoming from "./Incoming";
import ClassLists from "./ClassLists";
import Promotion from "./Promotion";
import ReportCard from "./ReportCard";
import PrintReadyCards from "./PrintReadyCards";

const CLOUD_NAME = "relkpx2p";
const UPLOAD_PRESET = "delight_passports_unsigned";
const MAX_BYTES = 1048576; // 1 MB
const OK_TYPES = ["image/jpeg", "image/png", "image/webp"];

async function uploadPassport(file, branchId, section) {
  const body = new FormData();
  body.append("file", file);
  body.append("upload_preset", UPLOAD_PRESET);
  body.append("folder", "delight_schools/passports/" + branchId + "/" + section);
  const res = await fetch("https://api.cloudinary.com/v1_1/" + CLOUD_NAME + "/image/upload", { method: "POST", body });
  if (!res.ok) throw new Error("photo-upload-failed");
  const data = await res.json();
  return { url: data.secure_url, publicId: data.public_id };
}

export default function Admissions() {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const classes = classOptions(section);

  const blank = { fullName: "", gender: "Male", dateOfBirth: "", classCode: classes[0][0], guardianName: "", guardianPhone: "" };
  const [f, setF] = useState(blank);
  const [photo, setPhoto] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState(null);
  const [loginFor, setLoginFor] = useState(null);
  const [viewingCard, setViewingCard] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const word = section === "primary" ? "pupil" : "student";
  const bump = () => setRefresh(r => r + 1);

  function choosePhoto(e) {
    const file = e.target.files[0];
    if (!file) return setPhoto(null);
    if (!OK_TYPES.includes(file.type)) {
      setMsg("Please choose a jpg, png or webp picture.");
      e.target.value = "";
      return setPhoto(null);
    }
    if (file.size > MAX_BYTES) {
      setMsg("The picture is too big. It must be less than 1 MB.");
      e.target.value = "";
      return setPhoto(null);
    }
    setMsg("");
    setPhoto(file);
  }

  async function register(e) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const year = new Date().getFullYear();
    const seqId = branchId + "_" + section + "_" + year;
    try {
      let passport = { url: null, publicId: null };
      if (photo) {
        setMsg("Uploading photo…");
        passport = await uploadPassport(photo, branchId, section);
      }
      // One safe step: take the next number and save the pupil together
      const number = await runTransaction(db, async tx => {
        const seqRef = doc(db, "admissionSequences", seqId);
        const seq = await tx.get(seqRef);
        const n = (seq.exists() ? seq.data().lastNumber : 0) + 1;
        const admNo = admissionNo(branchId, year, n);
        const studentId = seqId + "_" + n;

        tx.set(seqRef, { lastNumber: n });
        tx.set(doc(db, "students", studentId), {
          admissionNo: admNo,
          admissionSeq: n,
          fullName: f.fullName.trim(),
          gender: f.gender,
          dateOfBirth: f.dateOfBirth,
          section: section,
          branchId: branchId,
          classId: branchId + "_" + f.classCode,
          guardianName: f.guardianName.trim(),
          guardianPhone: f.guardianPhone.trim(),
          passportUrl: passport.url,
          passportPublicId: passport.publicId,
          studentAuthUid: null,
          status: "active",
          createdAt: serverTimestamp(),
          createdBy: uid,
          updatedAt: serverTimestamp(),
          updatedBy: uid
        });
        tx.set(doc(collection(db, "auditLogs")), {
          actorUid: uid, actorRole: "admission_officer", branchId: branchId, section: section,
          action: "student_registered", targetType: "student", targetId: studentId, reason: admNo, timestamp: serverTimestamp()
        });
        return admNo;
      });
      setMsg("Registered. Admission number: " + number);
      setF(blank);
      setPhoto(null);
      setFileKey(k => k + 1);
      bump();
    } catch (err) {
      if (err.message === "photo-upload-failed") {
        setMsg("The photo could not be uploaded, so nothing was saved. Try again or choose a different picture.");
      } else {
        setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
      }
    }
    setBusy(false);
  }

  function closeEditor(changed) {
    setEditing(null);
    if (changed) {
      setMsg("Saved.");
      bump();
    }
  }

  function closeLogin(changed) {
    setLoginFor(null);
    if (changed) {
      setMsg("Login created.");
      bump();
    }
  }

  function openReportCard(student, activeCfg) {
    if (!activeCfg) {
      setMsg("The Director has not set the current session and term yet.");
      window.scrollTo(0, 0);
      return;
    }
    setMsg("");
    setViewingCard({ student, config: activeCfg });
    setEditing(null);
    setLoginFor(null);
    window.scrollTo(0, 0);
  }

  // The buttons shown beside each pupil in the class lists
  function actions(s) {
    return (
      <>
        {!s.studentAuthUid && (
          <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }}
            onClick={() => { setLoginFor(s); setEditing(null); setViewingCard(null); window.scrollTo(0, 0); }}>Create login</button>
        )}
        <button type="button" onClick={() => { setEditing(s); setLoginFor(null); setViewingCard(null); window.scrollTo(0, 0); }}>Edit</button>
      </>
    );
  }

  return (
    <>
      <Shell branchId={branchId} />
      <main className="wrap">
        {viewingCard && (
          <ReportCard
            student={viewingCard.student}
            config={viewingCard.config}
            onClose={() => setViewingCard(null)}
          />
        )}

        {editing && (
          <StudentEditor
            student={editing}
            classes={classes}
            branchId={branchId}
            section={section}
            uid={uid}
            onClose={closeEditor}
          />
        )}

        {loginFor && (
          <StudentLogin student={loginFor} branchId={branchId} section={section} onClose={closeLogin} />
        )}

        <Section title={"Register a new " + word} defaultOpen>
          <form className="card" onSubmit={register}>
            <div className="field"><label>Full name</label>
              <input required value={f.fullName} onChange={set("fullName")} /></div>
            <div className="field"><label>Gender</label>
              <select value={f.gender} onChange={set("gender")}><option>Male</option><option>Female</option></select></div>
            <div className="field"><label>Date of birth</label>
              <input type="date" required value={f.dateOfBirth} onChange={set("dateOfBirth")} /></div>
            <div className="field"><label>Class</label>
              <select value={f.classCode} onChange={set("classCode")}>
                {classes.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select></div>
            <div className="field"><label>Guardian name</label>
              <input required value={f.guardianName} onChange={set("guardianName")} /></div>
            <div className="field"><label>Guardian phone</label>
              <input required inputMode="tel" value={f.guardianPhone} onChange={set("guardianPhone")} /></div>
            <div className="field"><label>Passport photo (optional, jpg, png or webp, under 1 MB)</label>
              <input key={fileKey} type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
              {photo && <img src={URL.createObjectURL(photo)} alt="Chosen passport" style={{ width: 80, height: 80, objectFit: "cover", borderRadius: 8 }} />}
            </div>
            <button disabled={busy}>{busy ? "Saving…" : "Register"}</button>
            {msg && <p role="status">{msg}</p>}
          </form>
        </Section>

        <Section title={"Register many " + word + "s at once"} subtitle="Paste a list or upload a CSV file">
          <BulkRegister onDone={bump} />
        </Section>

        {section === "secondary" && (
          <Section title="Incoming from Primary" subtitle="Admit Primary graduates into JSS 1">
            <Incoming onDone={bump} />
          </Section>
        )}

        <Section title={word.charAt(0).toUpperCase() + word.slice(1) + "s by class"} subtitle="Edit, create logins, view report cards and print lists">
          <ClassLists
            branchId={branchId}
            canRestore
            actorUid={uid}
            actions={actions}
            onOpenCard={openReportCard}
            refreshKey={refresh}
            renderClassTools={({ students, classCode, config: activeCfg }) => (
              <PrintReadyCards students={students} classCode={classCode} config={activeCfg} />
            )}
          />
        </Section>

        <Section title="Promotion and graduation" subtitle="Move classes up at the end of the year">
          <Promotion onDone={bump} />
        </Section>
      </main>
    </>
  );
}
