import { describe, it, expect } from "vitest";
import { isLessonVisible, learnerLanguages, parseLanguages, type LessonFacts, type VisibilityContext } from "@/lib/visibility";

/** ALE-97: Sichtbarkeit aus Klasse, Fächern, "für alle frei" und Überschreibung pro Benutzer. */
const noClass: VisibilityContext = { isAdmin: false, classId: null, classLanguages: null };
const classA: VisibilityContext = { isAdmin: false, classId: "ka", classLanguages: ["latein"] };
const admin: VisibilityContext = { isAdmin: true, classId: null, classLanguages: null };

function lesson(over: Partial<LessonFacts> = {}): LessonFacts {
  return { language: "latein", releasedToAll: false, classIds: [], override: null, ...over };
}

describe("isLessonVisible", () => {
  it("without class: exactly as before ALE-97 (released to all or individually granted)", () => {
    expect(isLessonVisible(lesson(), noClass)).toBe(false);
    expect(isLessonVisible(lesson({ releasedToAll: true }), noClass)).toBe(true);
    expect(isLessonVisible(lesson({ releasedToAll: true, language: "franzoesisch" }), noClass)).toBe(true);
    expect(isLessonVisible(lesson({ override: true }), noClass)).toBe(true);
    // Klassenfreigaben gelten nur für Mitglieder
    expect(isLessonVisible(lesson({ classIds: ["ka"] }), noClass)).toBe(false);
  });

  it("with class: released for the own class or for all, if the subject is active", () => {
    expect(isLessonVisible(lesson({ classIds: ["ka"] }), classA)).toBe(true);
    expect(isLessonVisible(lesson({ classIds: ["kb"] }), classA)).toBe(false);
    expect(isLessonVisible(lesson({ releasedToAll: true }), classA)).toBe(true);
    expect(isLessonVisible(lesson({ releasedToAll: true, language: "englisch" }), classA)).toBe(false);
    expect(isLessonVisible(lesson({ classIds: ["ka"], language: "englisch" }), classA)).toBe(false);
  });

  it("override: forced release wins over class and subject, forced lock wins over every release", () => {
    expect(isLessonVisible(lesson({ language: "englisch", override: true }), classA)).toBe(true);
    expect(isLessonVisible(lesson({ releasedToAll: true, classIds: ["ka"], override: false }), classA)).toBe(false);
    expect(isLessonVisible(lesson({ releasedToAll: true, override: false }), noClass)).toBe(false);
  });

  it("class without subjects sees only forced releases", () => {
    const empty: VisibilityContext = { isAdmin: false, classId: "ka", classLanguages: [] };
    expect(isLessonVisible(lesson({ releasedToAll: true, classIds: ["ka"] }), empty)).toBe(false);
    expect(isLessonVisible(lesson({ override: true }), empty)).toBe(true);
  });

  it("admins see every lesson", () => {
    expect(isLessonVisible(lesson({ override: false }), admin)).toBe(true);
  });
});

describe("learnerLanguages", () => {
  it("admins and learners without class get all subjects", () => {
    expect(learnerLanguages(admin, [])).toEqual(["latein", "englisch", "franzoesisch"]);
    expect(learnerLanguages(noClass, [])).toEqual(["latein", "englisch", "franzoesisch"]);
  });

  it("class subjects plus subjects of forced releases, in fixed order", () => {
    const fr: VisibilityContext = { isAdmin: false, classId: "kb", classLanguages: ["franzoesisch"] };
    expect(learnerLanguages(fr, [])).toEqual(["franzoesisch"]);
    expect(learnerLanguages(fr, ["latein", "franzoesisch"])).toEqual(["latein", "franzoesisch"]);
    expect(learnerLanguages({ ...fr, classLanguages: [] }, [])).toEqual([]);
  });
});

describe("parseLanguages", () => {
  it("keeps known subjects once, in fixed order, and ignores anything else", () => {
    expect(parseLanguages(["franzoesisch", "latein", "latein", "klingonisch", 3])).toEqual(["latein", "franzoesisch"]);
    expect(parseLanguages(null)).toEqual([]);
    expect(parseLanguages("latein")).toEqual([]);
  });
});
