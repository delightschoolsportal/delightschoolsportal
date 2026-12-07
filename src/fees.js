// Default fee for one term. The Cashier can change the amount for the branch.
export const DEFAULT_FEE = { primary: 14000, secondary: 21000 };

// Shows money like ₦14,000
export function naira(n) {
  return "₦" + Number(n || 0).toLocaleString("en-NG");
}

// "2026/2027" + "First Term" becomes "2026-2027_FirstTerm"
export function periodKey(session, term) {
  return session.replace("/", "-") + "_" + term.replace(/ /g, "");
}

// Name under which a branch's fee amount for a term is filed
export function scheduleId(branchId, session, term) {
  return branchId + "_" + periodKey(session, term);
}

// Name under which one pupil's fee account for a term is filed
export function ledgerId(session, term, studentId) {
  return periodKey(session, term) + "_" + studentId;
}
