import type { CampusItem } from "./types.ts";
import { createDemoData } from "./demo.ts";
import { addDays, dayKey } from "./dates.ts";
import { legacyRaw, readAppData } from "./validation.ts";
import { upcomingSaturday } from "./advice.ts";

// A single fictional STEM student, inspired by the requested AI / outdoor
// interests. No mailbox contents, names, account IDs, or real group posts.
export function createStudentExample(now = new Date(), weekend = false) {
  const data = createDemoData(now); const base = data.items[0]; const today = dayKey(now);
  const saturday = upcomingSaturday(today); const sunday = addDays(saturday, 1);
  const make = (id: string, fields: Partial<CampusItem>): CampusItem => {
    const item: CampusItem = { ...base, id, title: "", summary: "", date: null, time: null, deadline: null, deadlineTime: null, endTime: null, endDate: null, location: null, sourceUrl: null, registrationUrl: null,
      interests: [], sourceKind: "email", sourceName: "Course notice · example", mode: "example", reviewState: "verified", completed: false, eventStatus: "scheduled", course: null, academicType: null, rawMessageIds: [`legacy-${id}`], ...fields };
    item.originalText = `FICTIONAL STUDENT EXAMPLE — not a real email, GroupMe post, course requirement or reservation.\nTitle: ${item.title}\n${item.course ? `Course: ${item.course}\n` : ""}${item.date ? `Date: ${item.date}\n` : ""}${item.time ? `Time: ${item.time}\n` : ""}${item.endTime ? `End time: ${item.endTime}\n` : ""}${item.deadline ? `Deadline: ${item.deadline}\n` : ""}${item.deadlineTime ? `Deadline time: ${item.deadlineTime}\n` : ""}${item.location ? `Location: ${item.location}\n` : ""}\n${item.summary}`;
    return item;
  };
  data.items = [
    make("sample-lecture", { title: "AI guest lecture", summary: "Hear how students turn an AI idea into a useful prototype.", category: "learning", interests: ["AI & tech"], date: addDays(today, 1), time: "18:00", endTime: "19:00", location: "Innovation Studio · example", sourceName: "AI Society · example", sourceKind: "groupme" }),
    make("sample-climb", { title: "Climbing night", summary: "A beginner-friendly climbing session. It overlaps with the AI lecture.", category: "life", interests: ["Sports"], date: addDays(today, 1), time: "18:30", endTime: "20:00", location: "Climbing wall · example", sourceName: "Outdoor Club · example", sourceKind: "groupme" }),
    make("demo-build", { title: "Build night", summary: "Bring a small AI project, find a teammate, and build something together.", category: "learning", interests: ["AI & tech", "Engineering"], date: addDays(today, 3), time: "18:00", endTime: "20:00", sourceName: "AI Society · example", sourceKind: "groupme" }),
    weekend ? make("sample-club-meeting", { title: "Student club meeting", summary: "A Sunday planning meeting for a fictional student club.", category: "life", interests: ["Community"], date: sunday, time: "14:00", endTime: "15:00", sourceName: "Student club · example", sourceKind: "groupme" })
      : make("demo-outside", { title: "Weekend trail walk", summary: "An easy walk, fresh air, and a chance to meet other students.", category: "life", interests: ["Sports", "Community"], date: addDays(today, 5), time: "10:00", endTime: "11:30", sourceName: "Outdoor Club · example", sourceKind: "groupme" }),
    make("demo-arts", { title: "Campus photo walk", summary: "Explore campus with a camera. Beginners and phone photographers welcome.", category: "life", interests: ["Arts"], date: addDays(today, 6), time: "14:00", endTime: "15:00", sourceName: "Photography Club · example", sourceKind: "groupme" }),
    make("demo-career", { title: "Résumé refresh", summary: "Get quick feedback before your next internship application.", category: "learning", interests: ["Career"], date: addDays(today, 2), time: "17:00", endTime: "18:00", sourceName: "Career group · example" }),
    make("sample-programming", { title: "Problem set · loops & functions", summary: "Example coursework: finish the programming exercises and submit your file.", category: "learning", course: "CMPSC 131", academicType: "homework", kind: "deadline", deadline: weekend ? sunday : addDays(today, 4), deadlineTime: "23:59", interests: ["Engineering"] }),
    make("sample-physics", { title: "Physics practice set", summary: "Example coursework: review the circuit problems before submitting.", category: "learning", course: "PHYS 212", academicType: "homework", kind: "deadline", deadline: addDays(today, 2), deadlineTime: "23:59", interests: ["Engineering"] }),
    make("sample-quiz", { title: "Quiz · programming fundamentals", summary: "A fictional quiz reminder for testing the coursework page.", category: "learning", course: "CMPSC 131", academicType: "quiz", date: addDays(weekend ? saturday : today, 10), time: "18:15", endTime: "19:30", scope: "Example: loops, functions and lists", interests: ["AI & tech"] })
  ];
  data.rawMessages = data.items.map(item => ({ ...legacyRaw(item), sourceVersion: "student-example:v1" }));
  data.saved = []; data.dismissed = []; data.feedback = [];
  data.profile.courses = [{ code: "CMPSC 131", section: null }, { code: "PHYS 212", section: null }];
  data.preferences = { learning: 50, interests: ["AI & tech", "Engineering", "Sports"] };
  data.planner.activityIds = weekend ? ["sample-lecture", "sample-club-meeting"] : ["sample-lecture"]; data.planner.skippedIds = []; data.planner.activityMode = "grid"; data.planner.hideExamples = false;
  data.planner.events = [
    { id: "sample-class-cs", title: "CMPSC 131 · Class", date: today, time: "10:00", endTime: "10:50", location: "Example classroom", repeat: "weekly", weekdays: [1, 3], until: null, category: "course", originalText: "FICTIONAL STUDENT EXAMPLE — a sample weekly class, not an enrolled course schedule.", createdAt: now.toISOString(), example: true },
    { id: "sample-class-physics", title: "PHYS 212 · Class", date: today, time: "14:30", endTime: "15:20", location: "Example classroom", repeat: "weekly", weekdays: [2, 4], until: null, category: "course", originalText: "FICTIONAL STUDENT EXAMPLE — a sample weekly class, not an enrolled course schedule.", createdAt: now.toISOString(), example: true }
  ];
  return readAppData(JSON.stringify(data))!;
}
