import { businessTimeZone } from "../vision/vision.config";
import { formatCaptureTime } from "../vision/vision.time";

/**
 * Sign-in and sign-out frames.
 *
 * Every shift opens with a sign-in frame (clock-in: the worker starts the
 * extensions, opens the tools and logs in) and closes with a sign-out frame
 * (clock-out: hand-over and shutdown). Those minutes are transitional: they are
 * not the work that preceded or followed them, and when a report quotes them —
 * a shift report, or a period report covering consecutive shifts — the same
 * minutes end up inside two time frames at once.
 *
 * The analysis therefore works from a trimmed *analysed window*: the shift
 * minus its sign-in and sign-out frames. The frames are never given clock times
 * in the report either: they are referred to as "the start of the shift" and
 * "the end of the shift", and minute-level lateness is described in
 * qualitative bands. Keeping the rules in one module means the prompt, the
 * deterministic fallback and the sanitiser cannot drift apart.
 *
 * This is a reporting rule, not a data change: the stored screenshots, mouse
 * samples and narration keep the whole shift, so nothing is lost as evidence.
 */

/**
 * Ten minutes at each end is long enough to cover a sign-in and a sign-out and
 * short enough to leave a normal shift intact. A shorter shift shrinks both
 * frames instead (see buildSignInOutFrames).
 */
const FRAME_MINUTES = 10;
const MINUTE_MS = 60_000;

export const START_OF_SHIFT_LABEL = "Start of shift";
export const END_OF_SHIFT_LABEL = "End of shift";

/** How the prompt and the fallback explain the exclusion. */
export const SIGN_IN_OUT_EXCLUSION_NOTE =
  "The sign-in and sign-out frames are excluded from the evidence and from every time frame in this report. Never state the clock-in or clock-out time, or the number of minutes late or early. Refer to them only as 'the start of the shift' and 'the end of the shift', using the relative wording supplied.";

export type WorkingWindow = { start: Date; end: Date };

export type ShiftTimeFrames = {
  clockIn: Date;
  clockOut: Date;
  /** Sign-in frame: clock-in until the worker is settled. */
  signIn: WorkingWindow;
  /** Sign-out frame: hand-over until clock-out. */
  signOut: WorkingWindow;
  /** What the report analyses: the shift between the two frames. */
  analysed: WorkingWindow;
};

const toDate = (value?: Date | string | null) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * Builds the two transitional frames. A very short shift keeps at least half of
 * its recorded time in analysis (the frames shrink together), and a shift with
 * no usable clock-out has no frames at all, because there is no end to trim.
 */
export const buildSignInOutFrames = (input: {
  clockIn?: Date | string | null;
  clockOut?: Date | string | null;
}): ShiftTimeFrames | null => {
  const clockIn = toDate(input.clockIn);
  const clockOut = toDate(input.clockOut);
  if (!clockIn || !clockOut || clockOut.getTime() <= clockIn.getTime()) return null;

  const span = clockOut.getTime() - clockIn.getTime();
  const requested = FRAME_MINUTES * MINUTE_MS;
  const frameMs = Math.min(requested, span / 4);

  const signIn = { start: clockIn, end: new Date(clockIn.getTime() + frameMs) };
  const signOut = { start: new Date(clockOut.getTime() - frameMs), end: clockOut };

  return {
    clockIn,
    clockOut,
    signIn,
    signOut,
    analysed: { start: signIn.end, end: signOut.start },
  };
};

/**
 * Clips a reported time frame onto the analysed window. Returns null when the
 * frame falls entirely inside a sign-in or sign-out frame, which is what removes
 * the transitional windows from the report. A caption-style frame with start
 * equal to end (a single capture) is kept as a point when it is inside.
 */
export const clipToAnalysedWindow = (
  start: Date | string | null | undefined,
  end: Date | string | null | undefined,
  frames: ShiftTimeFrames | null
): WorkingWindow | null => {
  const from = toDate(start);
  const to = toDate(end);
  if (!from || !to || to.getTime() < from.getTime()) return null;
  if (!frames) return { start: from, end: to };

  if (from.getTime() === to.getTime()) {
    const at = from.getTime();
    const inside =
      at >= frames.analysed.start.getTime() && at <= frames.analysed.end.getTime();
    return inside ? { start: from, end: to } : null;
  }

  const clippedStart = Math.max(from.getTime(), frames.analysed.start.getTime());
  const clippedEnd = Math.min(to.getTime(), frames.analysed.end.getTime());
  if (clippedEnd <= clippedStart) return null;
  return { start: new Date(clippedStart), end: new Date(clippedEnd) };
};

/**
 * Qualitative wording for the shift start, derived from lateness but never
 * quoting it. The bands are deliberately coarse: the report says when the
 * worker started relative to the schedule, not at what minute.
 */
export const startTimingPhrase = (lateMinutes: number) => {
  const late = Number.isFinite(lateMinutes) ? Math.round(lateMinutes) : 0;
  if (late <= 0) return "at the scheduled start";
  if (late <= 5) return "just after the scheduled start";
  if (late <= 15) return "shortly after the scheduled start";
  if (late <= 30) return "materially after the scheduled start";
  return "well after the scheduled start";
};

/** Qualitative wording for the shift end, derived from overtime minutes. */
export const endTimingPhrase = (overtimeMinutes: number) => {
  const overtime = Number.isFinite(overtimeMinutes) ? Math.round(overtimeMinutes) : 0;
  if (overtime <= 0) return "at the scheduled end";
  if (overtime <= 15) return "just after the scheduled end";
  if (overtime <= 45) return "shortly after the scheduled end";
  return "well after the scheduled end";
};

/**
 * The clock times the report is not allowed to print, in both the padded and
 * unpadded forms the model might use ("09:07" and "9:07").
 */
export type SignInOutLabels = { start: string[]; end: string[] };

const clockVariants = (date: Date | null, timeZone: string): string[] => {
  if (!date) return [];
  const label = formatCaptureTime(date, timeZone);
  if (!/^\d{1,2}:\d{2}$/.test(label)) return [];
  const [hour, minute] = label.split(":");
  return [...new Set([label, `${Number(hour)}:${minute}`])];
};

export const signInOutLabels = (
  frames: ShiftTimeFrames | null,
  timeZone = businessTimeZone()
): SignInOutLabels => ({
  start: frames ? clockVariants(frames.clockIn, timeZone) : [],
  end: frames ? clockVariants(frames.clockOut, timeZone) : [],
});

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const replaceLabels = (value: string, labels: string[], replacement: string) => {
  let output = value;
  for (const label of labels) {
    const pattern = new RegExp(`(?<![\\d:])${escapeRegExp(label)}(?![\\d:])`, "g");
    output = output.replace(pattern, replacement);
  }
  return output;
};

/**
 * Lateness and early finishes are sign-in/sign-out details too, so a minute
 * count attached to either word is removed even when the model volunteers it.
 */
const DURATION_PATTERNS: [RegExp, string][] = [
  [/\b\d{1,3}[\s-]*(?:minutes?|mins?)\s+late\b/gi, "late"],
  [/\b(?:late by|lateness of|lateness was)\s+\d{1,3}\s*(?:minutes?|mins?)\b/gi, "late"],
  [/\b\d{1,3}[\s-]*(?:minutes?|mins?)\s+early\b/gi, "early"],
];

/** "09:07 arrived" becomes "the start of the shift arrived", never a time. */
export const scrubSignInOutTimes = (value: string, labels: SignInOutLabels) => {
  if (!value) return value;
  const withoutClock = replaceLabels(
    replaceLabels(value, labels.start, "the start of the shift"),
    labels.end,
    "the end of the shift"
  );
  return DURATION_PATTERNS.reduce(
    (output, [pattern, replacement]) => output.replace(pattern, replacement),
    withoutClock
  );
};

/**
 * The timeline's time column is short, so a boundary entry becomes the vague
 * label itself rather than a sentence fragment.
 */
export const vagueTimeLabel = (value: string, labels: SignInOutLabels) => {
  const text = String(value || "").trim();
  if (!text) return text;
  const contains = (label: string) => {
    const pattern = new RegExp(`(?<![\\d:])${escapeRegExp(label)}(?![\\d:])`);
    return pattern.test(text);
  };
  if (labels.start.some(contains)) return START_OF_SHIFT_LABEL;
  if (labels.end.some(contains)) return END_OF_SHIFT_LABEL;
  return text;
};
