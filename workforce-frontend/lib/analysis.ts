// Period-report helpers shared by the on-screen analysis page and the PDF.
//
// Total worked time is deliberately not rendered in the period report: a total
// depends on the chosen date range and duplicates when two reports overlap. The
// page and the PDF show a qualitative coverage label instead, and the utilisation
// percentage remains the quantitative signal.

export const workedCoverageLabel = (workedMinutes: number, scheduledMinutes: number) => {
  if (!scheduledMinutes || scheduledMinutes <= 0) return "Not scheduled";
  const share = workedMinutes / scheduledMinutes;
  if (share >= 0.995) return "At full schedule";
  if (share >= 0.95) return "Close to full";
  if (share >= 0.85) return "Most of schedule";
  if (share >= 0.7) return "Largely on schedule";
  if (share >= 0.5) return "Partly on schedule";
  if (share > 0) return "Below schedule";
  return "No recorded work";
};
