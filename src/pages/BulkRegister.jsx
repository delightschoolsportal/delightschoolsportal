import { useState } from "react";
import { doc, runTransaction, collection, query, where, getDocs, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../AuthContext";
import { classOptions, admissionNo } from "../branches";

const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// A pupil counts as already registered only if name, birth date and guardian all match
const sameKey = (name, dob, guardian) => norm(name) + "|" + dob + "|" + norm(guardian);

// Splits one line into cells. Works for tab (pasted from Excel), comma or semicolon (CSV).
function splitLine(line) {
  if (line.includes("\t")) return line.split("\t").map(s => s.trim());
  if (line.includes(";") && !line.includes(",")) return line.split(";").map(s => s.trim());
  const out = [];
  let cur = "";
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

// Accepts 25/03/2018 (day first) or 2018-03-25 and returns 2018-03-25, or null if it is not a real date
function parseDate(text) {
  const t = String(text || "").trim();
  let y, m, d;
  let a = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (a) { y = +a[1]; m = +a[2]; d = +a[3]; }
  else {
    a = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (!a) return null;
    d = +a[1]; m = +a[2]; y = +a[3];
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (y < 1990 || dt > new Date()) return null;
  return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}

function parseGender(text) {
  const g = norm(text);
  if (g === "m" || g === "male") return "Male";
  if (g === "f" || g === "female") return "Female";
  return null;
}

export default function BulkRegister({ onDone }) {
  const { profile } = useAuth();
  const { branchId, section, uid } = profile;
  const classes = classOptions(section);
  const word = section === "primary" ? "pupil" : "student";

  const [text, setText] = useState("");
  const [defaultClass, setDefaultClass] = useState("");
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // Looks up who is already registered, but only in the classes that appear in the list
  async function existingFor(classCodes) {
    const map = {};
    for (const code of classCodes) {
      const snap = await getDocs(query(collection(db, "students"), where("branchId", "==", branchId), where("classId", "==", branchId + "_" + code)));
      snap.docs.forEach(d => { const s = d.data(); map[sameKey(s.fullName, s.dateOfBirth, s.guardianName)] = true; });
    }
    return map;
  }

  // Turns the typed or uploaded text into checked rows
  async function check() {
    setMsg("");
    const classMap = {};
    classes.forEach(([code, name]) => { classMap[norm(code)] = code; classMap[norm(name)] = code; });

    let lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length > 0 && /name/i.test(splitLine(lines[0])[0] || "")) lines = lines.slice(1);
    if (lines.length === 0) return setMsg("Nothing to check yet. Paste a list or choose a file.");
    if (lines.length > 400) return setMsg("Please register at most 400 at a time.");

    const parsed = lines.map((line, i) => {
      const c = splitLine(line);
      const errors = [];
      const fullName = (c[0] || "").replace(/\s+/g, " ").trim();
      const gender = parseGender(c[1]);
      const dob = parseDate(c[2]);
      const classCode = classMap[norm(c[3])] || (!c[3] || !c[3].trim() ? defaultClass : "") || "";
      const guardianName = (c[4] || "").trim();
      let phone = (c[5] || "").replace(/[^0-9+]/g, "");
      if (/^\d{10}$/.test(phone)) phone = "0" + phone;

      if (!fullName) errors.push("name missing");
      if (!gender) errors.push("gender must be Male or Female");
      if (!dob) errors.push("date of birth not valid (use day/month/year)");
      if (!classCode) errors.push(c[3] && c[3].trim() ? "class not recognised" : "class missing");
      if (!guardianName) errors.push("guardian name missing");
      if (phone.replace(/\D/g, "").length < 7) errors.push("guardian phone missing");
      return { n: i + 1, fullName, gender, dob, classCode, guardianName, phone, errors };
    });

    setBusy(true);
    try {
      const codes = [...new Set(parsed.map(r => r.classCode).filter(Boolean))];
      const existing = await existingFor(codes);
      const seen = {};
      parsed.forEach(r => {
        if (r.fullName && r.dob && r.guardianName) {
          const key = sameKey(r.fullName, r.dob, r.guardianName);
          if (existing[key]) r.errors.push("already registered (same name, birth date and guardian)");
          else if (seen[key]) r.errors.push("repeated in this list (same name, birth date and guardian)");
          seen[key] = true;
        }
      });
      setRows(parsed);
    } catch {
      setMsg("Could not check for pupils already registered. Check your internet and try again.");
    }
    setBusy(false);
  }

  function readFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { setText(String(reader.result || "").replace(/^\uFEFF/, "")); setRows([]); };
    reader.readAsText(file);
  }

  function downloadTemplate() {
    const csv = "\uFEFFFull name,Gender,Date of birth,Class,Guardian name,Guardian phone\n" +
      "Aisha Bello,Female,25/03/2018," + classes[0][1] + ",Musa Bello,08012345678\n";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = "pupil-list-template.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const good = rows.filter(r => r.errors.length === 0);
  const bad = rows.length - good.length;

  // Saves one group: takes the next numbers and saves every pupil in the group together
  async function saveGroup(group, year) {
    const seqId = branchId + "_" + section + "_" + year;
    return runTransaction(db, async tx => {
      const seqRef = doc(db, "admissionSequences", seqId);
      const seq = await tx.get(seqRef);
      let n = seq.exists() ? seq.data().lastNumber : 0;
      const numbers = [];
      group.forEach(r => {
        n += 1;
        const admNo = admissionNo(branchId, year, n);
        const studentId = seqId + "_" + n;
        tx.set(doc(db, "students", studentId), {
          admissionNo: admNo, admissionSeq: n, fullName: r.fullName, gender: r.gender, dateOfBirth: r.dob,
          section, branchId, classId: branchId + "_" + r.classCode,
          guardianName: r.guardianName, guardianPhone: r.phone,
          passportUrl: null, passportPublicId: null, studentAuthUid: null, status: "active",
          createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid
        });
        tx.set(doc(collection(db, "auditLogs")), {
          actorUid: uid, actorRole: "admission_officer", branchId, section,
          action: "student_registered", targetType: "student", targetId: studentId, reason: admNo + " (bulk)", timestamp: serverTimestamp()
        });
        numbers.push(admNo);
      });
      tx.set(seqRef, { lastNumber: n });
      return numbers;
    });
  }

  async function register() {
    setMsg("");
    if (good.length === 0) return setMsg("There are no valid rows to register.");
    const text2 = "Register " + good.length + " " + word + "(s)?" + (bad > 0 ? "\n\n" + bad + " row(s) with problems will be skipped." : "");
    if (!window.confirm(text2)) return;
    setBusy(true);
    const year = new Date().getFullYear();
    let done = 0;
    let first = "";
    let last = "";
    try {
      for (let i = 0; i < good.length; i += 40) {
        const numbers = await saveGroup(good.slice(i, i + 40), year);
        if (!first) first = numbers[0];
        last = numbers[numbers.length - 1];
        done += numbers.length;
        setMsg("Registered " + done + " of " + good.length + "…");
      }
      setMsg("Done. Registered " + done + " " + word + "(s): " + first + " to " + last + "." + (bad > 0 ? " " + bad + " row(s) were skipped." : ""));
      setText("");
      setRows([]);
      if (onDone) onDone();
    } catch (err) {
      setMsg("Stopped after " + done + " registered (" + (err.code || err.message) + "). Check your internet, then paste the list again. Anyone already registered will be recognised and skipped.");
      if (onDone) onDone();
    }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>Register many {word}s at once</h2>
      <p>One {word} per row, with these columns in this order:
        <b> Full name, Gender, Date of birth (day/month/year), Class, Guardian name, Guardian phone</b>.
        Copy from Excel and paste below, or choose a CSV file. Photos can be added afterwards.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <button type="button" className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={downloadTemplate}>Download template</button>
        <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={readFile} />
      </div>

      <div className="field"><label>If the Class column is empty, use this class</label>
        <select value={defaultClass} onChange={e => setDefaultClass(e.target.value)}>
          <option value="">None. Use the Class column</option>
          {classes.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
        </select></div>

      <div className="field"><label>Paste the list here</label>
        <textarea rows={6} value={text} onChange={e => { setText(e.target.value); setRows([]); }}
          style={{ font: "inherit", padding: 10, borderRadius: 8, border: "1px solid var(--line)" }} /></div>

      <button type="button" onClick={check} disabled={busy}>{busy ? "Checking…" : "Check the list"}</button>

      {rows.length > 0 && (
        <>
          <p><b>{good.length}</b> ready · <b>{bad}</b> with problems</p>
          <div style={{ overflowX: "auto", maxHeight: 360, overflowY: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
              <thead>
                <tr>{["#", "Name", "Gender", "Date of birth", "Class", "Guardian", "Phone", "Check"].map(h =>
                  <th key={h} style={{ textAlign: "left", padding: "4px 6px", borderBottom: "1px solid var(--line)" }}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.n} style={{ background: r.errors.length ? "#fdecea" : "transparent" }}>
                    <td style={{ padding: "4px 6px" }}>{r.n}</td>
                    <td style={{ padding: "4px 6px" }}>{r.fullName}</td>
                    <td style={{ padding: "4px 6px" }}>{r.gender || "-"}</td>
                    <td style={{ padding: "4px 6px" }}>{r.dob || "-"}</td>
                    <td style={{ padding: "4px 6px" }}>{r.classCode ? classes.find(c => c[0] === r.classCode)[1] : "-"}</td>
                    <td style={{ padding: "4px 6px" }}>{r.guardianName}</td>
                    <td style={{ padding: "4px 6px" }}>{r.phone}</td>
                    <td style={{ padding: "4px 6px" }}>{r.errors.length ? r.errors.join(", ") : "OK"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" disabled={busy || good.length === 0} style={{ marginTop: 10 }} onClick={register}>
            {busy ? "Registering…" : "Register " + good.length + " " + word + "(s)"}
          </button>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
