// All subjects the school uses. Format: code: "Name"
export const SUBJECTS = {
  digital_tech: "Digital Technology",
  english: "English Language",
  hausa: "Hausa Language",
  intermediate_science: "Intermediate Science",
  islamic: "Islamic Studies",
  phe: "Physical and Health Education",
  livestock: "Livestock Farming",
  maths: "Mathematics",
  history: "Nigerian History",
  social_citizenship: "Social and Citizenship Education",
  agric: "Agricultural Science",
  computer: "Computer Studies",
  civic: "Civic Education",
  citizenship_heritage: "Citizenship and Heritage",
  geography: "Geography",
  chemistry: "Chemistry",
  physics: "Physics",
  biology: "Biology",
  government: "Government",
  economics: "Economics",
  financial_accounting: "Financial Accounting",
  commerce: "Commerce"
};

// SS subjects taken by everyone in SS 2 and SS 3
const SS_EVERYONE = ["english", "maths", "citizenship_heritage", "geography", "livestock", "digital_tech"];
const SS_SCIENCES = ["chemistry", "physics", "biology"];

// Subjects taken in each class group. Add or remove subject codes here.
// The key is the class level, or level plus arm for SS (SS1, SS2HUM, SS2SCI ...).
// Primary lists will be added when they are ready.
export const LEVEL_SUBJECTS = {
  JSS1: ["digital_tech", "english", "hausa", "intermediate_science", "islamic", "phe", "livestock", "maths", "history", "social_citizenship"],
  JSS2: ["digital_tech", "english", "hausa", "intermediate_science", "islamic", "phe", "livestock", "maths", "history", "social_citizenship"],
  JSS3: ["computer", "english", "hausa", "intermediate_science", "islamic", "phe", "agric", "maths", "history", "civic"],

  // SS 1: everyone takes everything, plus Commerce
  SS1: [...SS_EVERYONE, ...SS_SCIENCES, "government", "islamic", "hausa", "economics", "commerce"],

  SS2SCI: [...SS_EVERYONE, ...SS_SCIENCES],
  SS2HUM: [...SS_EVERYONE, "government", "islamic", "hausa", "financial_accounting"],

  SS3SCI: [...SS_EVERYONE, ...SS_SCIENCES],
  SS3HUM: [...SS_EVERYONE, "government", "islamic", "hausa", "economics"]
};

// Finds the class level from a class code: "JSS1A" becomes "JSS1", "SS1HUM" becomes "SS1"
export function levelOf(classCode) {
  const m = classCode.match(/^(CRE|NU1|NU2|P[1-5]|JSS[1-3]|SS[1-3])/);
  return m ? m[1] : null;
}

// The key used to look up a class's subjects
function groupKey(classCode) {
  const level = levelOf(classCode);
  if (level === "SS2" || level === "SS3") return level + (classCode.endsWith("HUM") ? "HUM" : "SCI");
  return level;
}

// Subjects for a class code, as a list of [code, name]
export function subjectsForClass(classCode) {
  const list = LEVEL_SUBJECTS[groupKey(classCode)] || [];
  return list.map(code => [code, SUBJECTS[code]]);
}
