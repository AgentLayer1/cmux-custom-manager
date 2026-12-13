/*
 * Example host sidebar · a pinned section: always open above Needs you, its header neither folds nor shows a chevron.
 */

import { manager } from "cmux-custom-manager/manager";

const app = () =>
  VStack({ spacing: 8 }, [
    manager({
      sections: [
        {
          label: "HOME",
          icon: "house.fill",
          color: "#0A84FF",
          pinned: true,
          folded: true,
          count: () => 1,
          content: () => Text("Always here").font(12),
        },
        {
          label: "INBOX",
          icon: "tray.full.fill",
          color: "#BF5AF2",
          folded: true,
          expandFirst: false,
          lead: () => Text("Pinned on top").font(12),
          cards: () => [{ key: "one", title: "A folded card" }],
        },
        {
          label: "EMPTY",
          icon: "tray",
          color: "#8E8E93",
          lead: () => Text("Nothing below").font(12),
          cards: () => [],
        },
      ],
    }),
    Spacer(),
  ]);

sidebar(app);
