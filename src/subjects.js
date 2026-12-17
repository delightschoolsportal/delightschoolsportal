// All subjects the school uses. Format: code: "Name"
export const SUBJECTS = {
  // Secondary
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
  commerce: "Commerce",
  basic_tech: "Basic Technology",
  business: "Business Studies",
  literature: "Literature In English",
  marketing: "Marketing",
  basic_sciences: "Basic Science",

  // Primary, Nursery and KG
  number_work: "Number Work",
  pre_reading: "Pre-Reading",
  moral_education: "Moral Education",
  oral_communication: "Oral Communication",
  phonetics: "Phonetics",
  rhymes: "Rhymes",
  civic_moral: "Civic and Moral Education",
  health_habit: "Health Habit",
  social_habit: "Social Habit",
  elementary_science: "Elementary Science",
  queen_primer: "Queen Primer",
  islamic_studies_irs: "Islamic Religion Studies",
  jolly_phonics: "Jolly Phonics",
  drawing: "Drawing/CCA",
  writing: "Writing",
  spelling_pronunciation: "Spelling and Pronunciation",
  basic_science: "Basic Science And Technology",
  national_value: "National Value",
  irk: "Islamic Religion Knowledge",
  hausa_primary: "Hausa",
  quant_reasoning: "Quantitative Reasoning",
  verbal_reasoning: "Verbal Reasoning",
  spelling: "Spelling",
  basic_science_kg: "Basic Science",
  creative_art: "Creative Art",
  ict: "I.C.T",
  news_conversation: "News and Conversation"
};

// SS subjects taken by everyone in SS 2 and SS 3
const SS_EVERYONE = ["english", "maths"];
const SS_SCIENCES = ["chemistry", "physics", "biology"];

// Primary 1 to 5 share these
const PRIMARY_COMMON = ["maths", "english", "basic_science", "national_value", "irk", "hausa_primary", "quant_reasoning", "verbal_reasoning", "spelling"];

// Subjects taken in each class group. Add or remove subject codes here.
// The key is the class level, or level plus arm for SS (SS1, SS2HUM, SS2SCI ...).
export const LEVEL_SUBJECTS = {
  KG: ["number_work", "pre_reading", "moral_education", "oral_communication", "phonetics", "rhymes", "basic_science_kg"],
  NU1: ["number_work", "pre_reading", "civic_moral", "health_habit", "social_habit", "elementary_science", "queen_primer", "rhymes", "writing", "drawing"],
  NU2: ["number_work", "islamic_studies_irs", "jolly_phonics", "health_habit", "social_habit", "elementary_science", "queen_primer", "drawing", "writing", "spelling_pronunciation"],
  P1: [...PRIMARY_COMMON, "drawing", "writing", "jolly_phonics"],
  P2: [...PRIMARY_COMMON, "drawing", "writing", "jolly_phonics"],
  P3: [...PRIMARY_COMMON, "drawing", "writing"],
  P4: [...PRIMARY_COMMON, "drawing", "writing"],
  P5: [...PRIMARY_COMMON, "drawing"],

  JSS1: ["digital_tech", "english", "hausa", "intermediate_science", "islamic", "phe", "livestock", "maths", "history", "social_citizenship"],
  JSS2: ["digital_tech", "english", "hausa", "intermediate_science", "islamic", "phe", "livestock", "maths", "history", "social_citizenship"],
  JSS3: ["computer", "english", "hausa", "basic_sciences", "islamic", "agric", "maths", "civic", "basic_tech", "business"],

  // SS 1: everyone takes everything, plus Commerce
  SS1: [...SS_EVERYONE, ...SS_SCIENCES, "government", "islamic", "hausa", "economics", "citizenship_heritage", "commerce", "literature", "marketing", "financial_accounting", "digital_tech", "geography"],

  SS2SCI: [...SS_EVERYONE, ...SS_SCIENCES, "citizenship_heritage", "digital_tech", "geography", "livestock"],
  SS2HUM: [...SS_EVERYONE, "government", "islamic", "hausa", "citizenship_heritage", "literature", "digital_tech", "livestock"],

  SS3SCI: [...SS_EVERYONE, ...SS_SCIENCES, "civic", "marketing", "economics", "islamic"],
  SS3HUM: [...SS_EVERYONE, "government", "islamic", "hausa", "economics", "civic", "literature", "marketing"]
};

// Subject lists that are different at one branch. A class listed here replaces the standard list for that branch only.
const NAS_P2_TO_5 = ["national_value", "basic_science", "irk", "hausa_primary", "verbal_reasoning", "quant_reasoning", "maths", "english", "spelling", "jolly_phonics"];

export const BRANCH_SUBJECTS = {
  PRI_NAS: {
    KG: ["number_work", "pre_reading", "writing", "rhymes", "phonetics", "oral_communication", "moral_education", "basic_science_kg"],
    NU1: ["pre_reading", "number_work", "queen_primer", "social_habit", "elementary_science", "health_habit", "creative_art", "writing", "rhymes", "spelling"],
    NU2: ["number_work", "creative_art", "queen_primer", "jolly_phonics", "social_habit", "health_habit", "spelling", "news_conversation", "basic_science_kg", "rhymes", "irk", "writing"],
    P1: ["maths", "english", "national_value", "basic_science", "jolly_phonics", "irk", "drawing", "writing", "spelling", "quant_reasoning", "verbal_reasoning"],
    P2: NAS_P2_TO_5,
    P3: NAS_P2_TO_5,
    P4: NAS_P2_TO_5,
    P5: NAS_P2_TO_5
  },

  PRI_BAK: {
    P3: [...LEVEL_SUBJECTS.P3, "computer", "phe"],
    P1: [...LEVEL_SUBJECTS.P1, "computer"],
    P5: ["maths", "english", "basic_science", "national_value", "irk", "hausa_primary", "quant_reasoning", "verbal_reasoning", "spelling", "ict", "phe"],
    P4: [...LEVEL_SUBJECTS.P4, "computer", "phe"]
  }
};

// Finds the class level from a class code: "JSS1A" becomes "JSS1", "SS1HUM" becomes "SS1"
export function levelOf(classCode) {
  const m = classCode.match(/^(KG|NU1|NU2|P[1-5]|JSS[1-3]|SS[1-3])/);
  return m ? m[1] : null;
}

// The key used to look up a class's subjects
function groupKey(classCode) {
  const level = levelOf(classCode);
  if (level === "SS2" || level === "SS3") return level + (classCode.endsWith("HUM") ? "HUM" : "SCI");
  return level;
}

// Pass the branch to use that branch's own list if it has one.
export function subjectsForClass(classCode, branchId) {
  const key = groupKey(classCode);
  const own = branchId && BRANCH_SUBJECTS[branchId] ? BRANCH_SUBJECTS[branchId][key] : null;
  const list = own || LEVEL_SUBJECTS[key] || [];
  return list.map(code => [code, SUBJECTS[code]]);
}
