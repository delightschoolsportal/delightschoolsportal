import { useRef, useState } from "react";
import html2canvas from "html2canvas";
import { BranchBadge } from "../components";
import { BRANCHES } from "../branches";
import { naira } from "../fees";

// r = receipt details. isCopy = true when this is a reprint. onUse() is called when the
// Cashier prints or saves a copy, so it can be recorded. onClose() closes the receipt.
export default function Receipt({ r, isCopy, onUse, onClose }) {
  const area = useRef(null);
  const [msg, setMsg] = useState("");
  const [logoOk, setLogoOk] = useState(true);
  const isPrimary = BRANCHES[r.branchId].section === "primary";
  const school = isPrimary ? "Delight Academy" : "Delight Secondary";
  const logo = "./" + (isPrimary ? "logo-primary.png" : "logo-secondary.png");

  function printIt() {
    if (onUse) onUse("print");
    window.print();
  }

  async function savePicture() {
    setMsg("Preparing picture…");
    try {
      if (onUse) onUse("picture");
      const canvas = await html2canvas(area.current, { scale: 2, backgroundColor: "#ffffff" });
      canvas.toBlob(blob => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "receipt-" + r.receiptNo.replace(/\//g, "-") + (isCopy ? "-copy" : "") + ".png";
        link.click();
        URL.revokeObjectURL(link.href);
        setMsg("");
      }, "image/png");
    } catch {
      setMsg("Could not make the picture. Use Print / Save as PDF instead.");
    }
  }

  const row = { display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 0", borderBottom: "1px solid var(--line)" };

  return (
    <div className="card">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #receipt-area, #receipt-area * { visibility: visible; }
          #receipt-area { position: absolute; left: 0; top: 0; width: 100%; border: none !important; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div id="receipt-area" ref={area} style={{ position: "relative", background: "#fff", color: "#16221a", padding: 20, border: "1px solid var(--line)", borderRadius: 8, overflow: "hidden" }}>
        {isCopy && (
          <div style={{ position: "absolute", top: "40%", left: 0, right: 0, textAlign: "center", fontSize: 96, fontWeight: 800, color: "rgba(0,0,0,0.07)", transform: "rotate(-25deg)", pointerEvents: "none" }}>COPY</div>
        )}
        <div style={{ textAlign: "center", marginBottom: 10 }}>
          {logoOk && (
            <img src={logo} alt={school + " logo"} onError={() => setLogoOk(false)}
              style={{ height: 72, maxWidth: 160, objectFit: "contain", marginBottom: 6 }} />
          )}
          <h2 style={{ margin: "0 0 2px" }}>{school}</h2>
          <div style={{ fontSize: 13 }}>Centre for Academic Excellence</div>
          <div style={{ marginTop: 8 }}><BranchBadge branchId={r.branchId} /></div>
          <h3 style={{ margin: "12px 0 0" }}>PAYMENT RECEIPT{isCopy ? " (COPY)" : ""}</h3>
        </div>

        <div style={row}><span>Receipt number</span><b>{r.receiptNo}</b></div>
        <div style={row}><span>Date paid</span><b>{r.date}</b></div>
        <div style={row}><span>Pupil / student</span><b>{r.studentName}</b></div>
        <div style={row}><span>Admission number</span><b>{r.admissionNo}</b></div>
        <div style={row}><span>Class</span><b>{r.className}</b></div>
        <div style={row}><span>Session and term</span><b>{r.session} · {r.term}</b></div>
        <div style={row}><span>Payment method</span><b>{r.method}</b></div>
        {r.referenceNo && <div style={row}><span>Reference number</span><b>{r.referenceNo}</b></div>}
        <div style={row}><span>Balance before this payment</span><b>{naira(r.balanceBefore)}</b></div>
        <div style={{ ...row, fontSize: 18 }}><span>Amount paid</span><b>{naira(r.amount)}</b></div>
        <div style={row}><span>Outstanding balance</span><b>{naira(r.balanceBefore - r.amount)}</b></div>
        {r.note && <div style={row}><span>Note</span><b>{r.note}</b></div>}

        <div style={{ marginTop: 28, display: "flex", justifyContent: "space-between", gap: 20 }}>
          <div style={{ flex: 1 }}>
            <div style={{ borderTop: "1px solid #16221a", paddingTop: 4, fontSize: 12 }}>Received by: {r.cashierName || "Cashier"}</div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ borderTop: "1px solid #16221a", paddingTop: 4, fontSize: 12 }}>Signature / stamp</div>
          </div>
        </div>
      </div>

      <div className="no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <button onClick={printIt}>Print / Save as PDF</button>
        <button onClick={savePicture}>Save as picture</button>
        <button className="ghost" style={{ color: "var(--ink)", borderColor: "var(--line)" }} onClick={onClose}>Close</button>
      </div>
      {msg && <p className="no-print" role="status">{msg}</p>}
    </div>
  );
}
