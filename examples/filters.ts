/*
 * Example host sidebar · a section that filters its cards by kind: chips over the open section, one per first badge.
 */

import { manager } from "cmux-custom-manager/manager";

const REVIEW = { text: "reviews", color: "#FF375F", icon: "sparkles" };
const CI = { text: "ci", color: "#FF9F0A", icon: "sparkles" };
const NOTE = { text: "Note", color: "#64D2FF", icon: "note.text" };

const app = () =>
  VStack({ spacing: 8 }, [
    manager({
      sections: [
        {
          label: "INBOX",
          icon: "tray.full.fill",
          color: "#BF5AF2",
          folded: true,
          expandFirst: false,
          filters: true,
          cards: () => [
            { key: "r1", title: "Review the export button", badges: [REVIEW] },
            { key: "r2", title: "Review the rate limiter", badges: [REVIEW, { text: "Dec 16", color: "#FF9F0A", icon: "calendar" }] },
            { key: "c1", title: "CI failing on the footer", badges: [CI] },
            { key: "n1", title: "A flaky test pattern", badges: [NOTE] },
          ],
        },
        {
          label: "QUIET",
          icon: "tray",
          color: "#8E8E93",
          filters: true,
          cards: () => [
            { key: "q1", title: "Only one kind here", badges: [{ text: "ideas", color: "#30D158", icon: "lightbulb" }] },
            { key: "q2", title: "And another of it", badges: [{ text: "ideas", color: "#30D158", icon: "lightbulb" }] },
          ],
        },
      ],
    }),
    Spacer(),
  ]);

sidebar(app);
