import { useEffect, useState } from "react";
import { doc, getDoc, getDocs, collection, query, where, writeBatch, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { classOptions } from "../branches";
import { subjectsForClass } from "../subjects";
import { periodKey } from "../fees";
import { headRemarkFor } from "../remarks";
import ReportCard from "./ReportCard";
import PrintReadyCards from "./PrintReadyCards";

export default function HeadReview() {
  const { profile } = useAuth();
  const { branchId, section, uid, role } = profile;
  const classes = classOptions(section);
  const word = role === "exam_officer" ? "Exam Officer" : section === "primary" ? "Headteacher" : "Principal";

  const [classCode, setClassCode] = useState(classes[0][0]);
  const [config, setConfig] = useState(null);
  const [students, setStudents] = useState([]);
  const [summaries, setSummaries] = useState({});
  const [scoreCount, setScoreCount] = useState({});
  const [totals, setTotals] = useState({});
  const [selected, setSelected] = useState(null);
  const [remark, setRemark] = useState("");
  const [bulkRemark, setBulkRemark] = useState("");
  const [card, setCard] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const classId = branchId + "_" + classCode;
  const subjectTotal = subjectsForClass(classCode, branchId).length;

  async function load() {
    const cfgSnap = await getDoc(doc(db, "academicConfig", "active"));
    if (!cfgSnap.exists()) return setMsg("The Director has not set the current session and term yet.");
    const cfg = cfgSnap.data();
    setConfig(cfg);

    const sSnap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId), where("classId", "==", classId)));
    const list = sSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.status === "active");
    list.sort((a, b) => a.fullName.localeCompare(b.fullName));
    setStudents(list);

    const tSnap = await getDocs(query(
      collection(db, "studentTermSummaries"),
      where("branchId", "==", branchId), where("session", "==", cfg.session), where("term", "==", cfg.term), where("classId", "==", classId)
    ));
    const map = {};
    tSnap.docs.forEach(d => { map[d.data().studentId] = d.data(); });
    setSummaries(map);

    const scSnap = await getDocs(query(
      collection(db, "scores"),
      where("branchId", "==", branchId), where("session", "==", cfg.session), where("term", "==", cfg.term), where("classId", "==", classId)
    ));
    const counts = {};
    const sums = {};
    scSnap.docs.forEach(d => {
      const s = d.data();
      counts[s.studentId] = (counts[s.studentId] || 0) + 1;
      sums[s.studentId] = (sums[s.studentId] || 0) + s.total;
    });
    setScoreCount(counts);
    setTotals(sums);
  }

  useEffect(() => {
    setSelected(null);
    setCard(null);
    setMsg("");
    load().catch(() => setMsg("Could not load the class."));
  }, [classCode]);

  function openPupil(s) {
    setSelected(s);
    setRemark(summaries[s.id] && summaries[s.id].headRemark ? summaries[s.id].headRemark : "");
    setMsg("");
    window.scrollTo(0, 0);
  }

  const summaryRef = s => doc(db, "studentTermSummaries", periodKey(config.session, config.term) + "_" + s.id);

  // A remark written automatically from the pupil's average score and attendance
  function autoFor(s) {
    const n = scoreCount[s.id] || 0;
    const avg = n ? totals[s.id] / n : 0;
    const t = summaries[s.id];
    return headRemarkFor(avg, t && t.daysOpen ? t.daysPresent / t.daysOpen : 1);
  }

  // Position by total score: 1 + the number of pupils with a higher total. Equal totals share a position.
  function positionOf(s) {
    const mine = totals[s.id];
    if (!mine) return null;
    const higher = students.filter(o => (totals[o.id] || 0) > mine).length;
    return { position: higher + 1, classSize: students.length };
  }

  // Writes in groups so a very large class still fits the database's limits.
  // Every pupil with a result sheet gets their position; pupils in approveSet are also approved.
  async function writeAll(approveSet, extraFor, auditAction) {
    const targets = students.filter(s => summaries[s.id] && (approveSet.includes(s) || positionOf(s)));
    for (let i = 0; i < targets.length; i += 150) {
      const batch = writeBatch(db);
      targets.slice(i, i + 150).forEach(s => {
        const ref = summaryRef(s);
        const changes = { updatedAt: serverTimestamp() };
        const pos = positionOf(s);
        if (pos) { changes.position = pos.position; changes.classSize = pos.classSize; }
        if (approveSet.includes(s)) {
          changes.approvedByHead = true; changes.approvedByUid = uid; changes.approvedAt = serverTimestamp();
          Object.assign(changes, extraFor(s));
          batch.set(doc(collection(db, "auditLogs")), {
            actorUid: uid, actorRole: role, branchId, section, action: auditAction,
            targetType: "studentTermSummary", targetId: ref.id, reason: s.fullName, timestamp: serverTimestamp()
          });
        }
        batch.update(ref, changes);
      });
      await batch.commit();
    }
  }

  // action: "remark" saves the remark only, "approve" saves it and approves, "unapprove" reopens the result
  async function act(action) {
    const t = summaries[selected.id];
    if (!t) return setMsg("The class teacher has not filled in this pupil's attendance and ratings yet.");
    if (action === "remark" && !remark.trim()) return setMsg("Please write your remark first.");
    if (action === "approve") {
      const have = scoreCount[selected.id] || 0;
      if (have === 0) return setMsg("There are no scores for this pupil yet.");
      if (have < subjectTotal && !window.confirm("Only " + have + " of " + subjectTotal + " subjects have scores. Approve anyway?")) return;
      if (!window.confirm("Approve the result of " + selected.fullName + "? The teachers will no longer be able to change it.")) return;
    }
    if (action === "unapprove" && !window.confirm("Reopen the result of " + selected.fullName + " so teachers can correct it?")) return;
    setBusy(true);
    setMsg("");
    try {
      if (action === "approve") {
        await writeAll([selected], () => ({ headRemark: remark.trim() || autoFor(selected), headRemarkByUid: uid }), "result_approved");
      } else {
        const ref = summaryRef(selected);
        const changes = { updatedAt: serverTimestamp() };
        if (action === "remark") { changes.headRemark = remark.trim(); changes.headRemarkByUid = uid; }
        if (action === "unapprove") { changes.approvedByHead = false; changes.approvedByUid = uid; changes.approvedAt = serverTimestamp(); }
        const batch = writeBatch(db);
        batch.update(ref, changes);
        if (action === "unapprove") {
          batch.set(doc(collection(db, "auditLogs")), {
            actorUid: uid, actorRole: role, branchId, section, action: "result_unapproved",
            targetType: "studentTermSummary", targetId: ref.id, reason: selected.fullName, timestamp: serverTimestamp()
          });
        }
        await batch.commit();
      }
      setMsg(action === "approve" ? "Approved." : action === "unapprove" ? "Result reopened." : "Remark saved.");
      setSelected(null);
      await load();
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  // Pupils whose result can be approved in one go
  const ready = students.filter(s => summaries[s.id] && summaries[s.id].approvedByHead !== true && (scoreCount[s.id] || 0) > 0);
  const needRemark = ready.filter(s => !summaries[s.id].headRemark);
  const incomplete = ready.filter(s => (scoreCount[s.id] || 0) < subjectTotal);
  const approvedList = students.filter(s => summaries[s.id] && summaries[s.id].approvedByHead === true);

  async function approveAll() {
    setMsg("");
    if (ready.length === 0) return setMsg("No pupils are ready for approval yet. Each needs attendance and ratings done, and at least one score.");
    let text = "Approve " + ready.length + " pupil(s) in this class? The teachers will no longer be able to change them.";
    if (needRemark.length > 0) text += "\n\n" + needRemark.length + " pupil(s) have no remark yet, so one will be written automatically from each pupil's average.";
    if (incomplete.length > 0) text += "\n\n" + incomplete.length + " of them do not have scores for every subject.";
    if (!window.confirm(text)) return;
    setBusy(true);
    try {
      await writeAll(ready, s => (summaries[s.id].headRemark ? {} : { headRemark: bulkRemark.trim() || autoFor(s), headRemarkByUid: uid }), "result_approved");
      setMsg("Approved " + ready.length + " pupil(s). Positions saved.");
      await load();
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  // Recalculates and saves positions only, for example after a score was corrected
  async function updatePositions() {
    setMsg("");
    setBusy(true);
    try {
      await writeAll([], () => ({}), "positions_updated");
      setMsg("Positions updated.");
      await load();
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  async function reopenAll() {
    setMsg("");
    if (approvedList.length === 0) return setMsg("No approved results in this class.");
    if (!window.confirm("Reopen all " + approvedList.length + " approved result(s) in this class so teachers can correct them?")) return;
    setBusy(true);
    try {
      for (let i = 0; i < approvedList.length; i += 150) {
        const batch = writeBatch(db);
        approvedList.slice(i, i + 150).forEach(s => {
          const ref = summaryRef(s);
          batch.update(ref, { approvedByHead: false, approvedByUid: uid, approvedAt: serverTimestamp(), updatedAt: serverTimestamp() });
          batch.set(doc(collection(db, "auditLogs")), {
            actorUid: uid, actorRole: role, branchId, section, action: "result_unapproved",
            targetType: "studentTermSummary", targetId: ref.id, reason: s.fullName + " (bulk)", timestamp: serverTimestamp()
          });
        });
        await batch.commit();
      }
      setMsg("Reopened " + approvedList.length + " result(s).");
      await load();
    } catch (err) {
      setMsg("Not saved. Check your internet and try again (" + (err.code || err.message) + ").");
    }
    setBusy(false);
  }

  if (card) return <ReportCard student={card} config={config} onClose={() => setCard(null)} />;

  const t = selected ? summaries[selected.id] : null;
  const approved = !!(t && t.approvedByHead === true);

  return (
    <>
      {selected && (
        <div className="card">
          <h2>{selected.fullName}</h2>
          <p>{selected.admissionNo} · {scoreCount[selected.id] || 0} of {subjectTotal} subjects scored{approved ? " · APPROVED" : ""}</p>
          {!t && <p className="err">The class teacher has not filled in this pupil's attendance and ratings yet.</p>}
          {t && t.formTeacherRemark && <p><b>Teacher's remark:</b> {t.formTeacherRemark}</p>}
          <div className="field"><label>Your remark ({word}), optional. If left empty, one is written automatically when you approve.</label>
            <textarea rows={3} maxLength={300} disabled={approved} value={remark} onChange={e => setRemark(e.target.value)}
              style={{ font: "inherit", padding: 10, borderRadius: 8, border: "1px solid var(--line)" }} /></div>
          {!approved && t && (scoreCount[selected.id] || 0) > 0 && <p><small>Automatic remark: {autoFor(selected)}</small></p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {!approved && <button disabled={busy} onClick={() => act("remark")}>Save remark</button>}
            {!approved && <button disabled={busy} onClick={() => act("approve")}>Save and approve</button>}
            {approved && <button disabled={busy} style={{ background: "#a4262c", borderColor: "#a4262c" }} onClick={() => act("unapprove")}>Reopen result</button>}
            <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={() => setCard(selected)}>View report card</button>
            <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={() => setSelected(null)}>Close</button>
          </div>
          {msg && <p role="alert" className="err">{msg}</p>}
        </div>
      )}

      <div className="card">
        <h2>Results review and approval</h2>
        {config && <p>{config.session} · {config.term}</p>}
        <div className="field"><label>Class</label>
          <select value={classCode} onChange={e => setClassCode(e.target.value)}>
            {classes.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select></div>

        <div className="card" style={{ background: "var(--soft)" }}>
                    <h3 style={{ marginTop: 0 }}>Approve the whole class</h3>
          <PrintReadyCards students={students} classCode={classCode} config={config} />
          <p>{ready.length} pupil(s) ready · {approvedList.length} already approved · {students.length} in the class</p>
          {needRemark.length > 0 && (
            <div className="field"><label>Same remark for the {needRemark.length} pupil(s) without one (optional). Leave empty to write each one automatically.</label>
              <textarea rows={2} maxLength={300} value={bulkRemark} onChange={e => setBulkRemark(e.target.value)}
                style={{ font: "inherit", padding: 10, borderRadius: 8, border: "1px solid var(--line)" }} /></div>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button disabled={busy} onClick={approveAll}>Approve all ready pupils ({ready.length})</button>
            <button disabled={busy} className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={updatePositions}>Update positions</button>
            {approvedList.length > 0 && (
              <button disabled={busy} style={{ background: "#a4262c", borderColor: "#a4262c" }} onClick={reopenAll}>Reopen all approved ({approvedList.length})</button>
            )}
          </div>
        </div>

        {!selected && msg && <p role="status">{msg}</p>}
        {students.length === 0 && <p>No pupils in this class yet.</p>}
        {students.map(s => {
          const sm = summaries[s.id];
          const done = !!sm;
          const ok = !!(sm && sm.approvedByHead === true);
          return (
            <div key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0", flexWrap: "wrap" }}>
              <span style={{ flex: 1, minWidth: 220 }}>
                <b>{s.fullName}</b><br />
                <small>{s.admissionNo} · Scores {scoreCount[s.id] || 0}/{subjectTotal} · Ratings {done ? "done" : "not done"} · {ok ? "APPROVED" : "Not approved"}{sm && sm.position ? " · Position " + sm.position + "/" + sm.classSize : ""}</small>
              </span>
              <button type="button" onClick={() => openPupil(s)}>Review</button>
            </div>
          );
        })}
      </div>
    </>
  );
}
