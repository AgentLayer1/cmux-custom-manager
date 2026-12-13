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
      ],
    }),
    Spacer(),
  ]);

sidebar(app);
