import { useState } from "react";
import { doc, collection, writeBatch, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

const CLOUD_NAME = "relkpx2p";
const UPLOAD_PRESET = "delight_passports_unsigned";
const MAX_BYTES = 1048576; // 1 MB
const OK_TYPES = ["image/jpeg", "image/png", "image/webp"];

function thumb(url) {
  return url.replace("/upload/", "/upload/f_auto,q_auto,w_200,h_200,c_fill,g_face/");
}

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

// Shows a box to change one pupil's details or photo, or to archive the pupil.
// student: the pupil (including id). classes: list of [code, name]. onClose(true) means something changed.
export default function StudentEditor({ student, classes, branchId, section, uid, onClose }) {
  const start = {
    fullName: student.fullName,
    gender: student.gender,
    dateOfBirth: student.dateOfBirth,
    classCode: student.classId.replace(branchId + "_", ""),
    guardianName: student.guardianName,
    guardianPhone: student.guardianPhone
  };
  const [f, setF] = useState(start);
  const [photo, setPhoto] = useState(null);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });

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

  const detailsChanged = Object.keys(start).some(k => start[k] !== f[k]);
  // Adding a first photo to a pupil who has none, and changing nothing else, needs no reason
  const onlyAddingPhoto = !!photo && !student.passportUrl && !detailsChanged;

  async function save(e) {
    e.preventDefault();
    if (!detailsChanged && !photo) return setMsg("Nothing has been changed.");
    if (!onlyAddingPhoto && !reason.trim()) return setMsg("Please write the reason for this change.");
    if (!window.confirm("Save these changes to " + student.fullName + "?")) return;
    setBusy(true);
    setMsg("");
    try {
      let passport = null;
      if (photo) {
        setMsg("Uploading photo…");
        passport = await uploadPassport(photo, branchId, section);
      }
      const newData = {
        fullName: f.fullName.trim(),
        gender: f.gender,
        dateOfBirth: f.dateOfBirth,
        classId: branchId + "_" + f.classCode,
        guardianName: f.guardianName.trim(),
        guardianPhone: f.guardianPhone.trim()
      };
      const before = {
        fullName: student.fullName, gender: student.gender, dateOfBirth: student.dateOfBirth,
        classId: student.classId, guardianName: student.guardianName, guardianPhone: student.guardianPhone
      };
      const changes = { ...newData, updatedAt: serverTimestamp(), updatedBy: uid };
      if (passport) { changes.passportUrl = passport.url; changes.passportPublicId = passport.publicId; }

      const batch = writeBatch(db);
      batch.update(doc(db, "students", student.id), changes);
      batch.set(doc(collection(db, "auditLogs")), {
        actorUid: uid, actorRole: "admission_officer", branchId, section,
        action: passport ? "student_edited_with_photo" : "student_edited", targetType: "student", targetId: student.id,
        reason: onlyAddingPhoto ? "Photo added" : reason.trim(), beforeSummary: before, afterSummary: newData, timestamp: serverTimestamp()
      });
      await batch.commit();
      onClose(true);
    } catch (err) {
      if (err.message === "photo-upload-failed") setMsg("The photo could not be uploaded, so nothing was saved. Try again.");
      else setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
      setBusy(false);
    }
  }

  async function archive() {
    if (!reason.trim()) return setMsg("Please write the reason before archiving.");
    if (!window.confirm("Archive " + student.fullName + "? They will be removed from the active list. Their records are kept safe.")) return;
    setBusy(true);
    setMsg("");
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "students", student.id), {
        status: "archived", deletedAt: serverTimestamp(), deletedBy: uid, deletionReason: reason.trim(),
        updatedAt: serverTimestamp(), updatedBy: uid
      });
      batch.set(doc(collection(db, "auditLogs")), {
        actorUid: uid, actorRole: "admission_officer", branchId, section,
        action: "student_archived", targetType: "student", targetId: student.id,
        reason: reason.trim(), timestamp: serverTimestamp()
      });
      await batch.commit();
      onClose(true);
    } catch (err) {
      setMsg("Not archived. Check your internet and try again (" + (err.code || err.message) + ").");
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>Edit {student.fullName}</h2>
      <p>Admission number: <b>{student.admissionNo}</b> (cannot be changed)</p>

      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        {photo
          ? <img src={URL.createObjectURL(photo)} alt="New passport" style={{ width: 80, height: 80, objectFit: "cover", borderRadius: 8 }} />
          : student.passportUrl
            ? <img src={thumb(student.passportUrl)} alt="Passport" style={{ width: 80, height: 80, objectFit: "cover", borderRadius: 8 }} />
            : <div style={{ width: 80, height: 80, background: "var(--soft)", borderRadius: 8 }} />}
        <div className="field" style={{ margin: 0 }}>
          <label>{student.passportUrl ? "Replace passport photo (jpg, png or webp, under 1 MB)" : "Add passport photo (jpg, png or webp, under 1 MB)"}</label>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
        </div>
      </div>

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
      <div className="field"><label>
        {onlyAddingPhoto ? "Reason (not needed when only adding a first photo)" : "Reason (needed for changing details, replacing a photo, or archiving)"}
      </label>
        <input value={reason} onChange={e => setReason(e.target.value)} /></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button disabled={busy}>{busy ? "Please wait…" : "Save changes"}</button>
        <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} disabled={busy} onClick={() => onClose(false)}>Cancel</button>
        <button type="button" disabled={busy} style={{ background: "#a4262c", borderColor: "#a4262c" }} onClick={archive}>Archive</button>
      </div>
      {msg && <p role="alert" className="err">{msg}</p>}
    </form>
  );
}
