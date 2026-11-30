import { SCORE_COMPONENTS, GRADES } from "./branches";

// The highest mark for each score part. Uses the school's settings if the Director has changed them.
export function componentsFor(config) {
  const custom = config && config.componentMax ? config.componentMax : {};
  return SCORE_COMPONENTS.map(c => ({ ...c, max: custom[c.key] !== undefined ? custom[c.key] : c.max }));
}

// Adds up the five scores (empty boxes count as zero)
export function totalOf(scores) {
  return SCORE_COMPONENTS.reduce((sum, c) => sum + (Number(scores[c.key]) || 0), 0);
}

// Finds the grade and remark for a total, for example { grade: "A", remark: "Excellent" }
export function gradeOf(total) {
  return GRADES.find(g => total >= g.min) || GRADES[GRADES.length - 1];
}
