// Writes a short remark from a pupil's average score. attendance is days present divided by days open (0 to 1).
const CLASS = [
  [70, "An excellent result. Keep up the good work."],
  [60, "A very good performance. Keep it up and aim higher."],
  [50, "A good result. With more effort, you can do even better."],
  [45, "A fair pass. More effort and regular practice are needed."],
  [40, "A weak performance. You must work harder and study more."],
  [0, "A poor result. Serious improvement is needed. Please seek extra help."]
];

const HEAD = [
  [70, "Excellent result. Congratulations. Keep it up."],
  [60, "Very good result. Well done. Continue to improve."],
  [50, "Good result. Keep working hard to do better."],
  [45, "Fair result. There is room for improvement."],
  [40, "Weak result. Greater effort is expected next term."],
  [0, "Poor result. Parents are advised to give close support and supervision."]
];

function pick(list, average, attendance) {
  const text = (list.find(([min]) => average >= min) || list[list.length - 1])[1];
  return attendance < 0.75 ? text + " Attendance is poor and must improve." : text;
}

export const classRemark = (average, attendance = 1) => pick(CLASS, average, attendance);
export const headRemarkFor = (average, attendance = 1) => pick(HEAD, average, attendance);
