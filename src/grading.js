import { SCORE_PARTS, GRADES } from "./branches";

// The score parts for a section, with the highest mark for each.
// Uses the school's own settings if the Director has changed them.
// Primary settings are stored with a "p_" in front (p_ca, p_exam) so they never mix with Secondary.
export function componentsFor(config, section) {
  const custom = config && config.componentMax ? config.componentMax : {};
  const prefix = section === "primary" ? "p_" : "";
  return SCORE_PARTS[section].map(c => {
    const set = custom[prefix + c.key];
    return { ...c, max: set !== undefined ? set : c.max };
  });
}

// Adds up the scores (empty boxes count as zero)
export function totalOf(scores) {
  return ["ca", "ca1", "assign1", "ca2", "assign2", "exam"]
    .reduce((sum, key) => sum + (Number(scores[key]) || 0), 0);
}

// Finds the grade and remark for a total, for example { grade: "A", remark: "Excellent" }
export function gradeOf(total) {
  return GRADES.find(g => total >= g.min) || GRADES[GRADES.length - 1];
}
