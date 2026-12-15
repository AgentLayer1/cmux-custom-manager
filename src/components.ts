import { type Card, epoch, fmtSpan, jump, type Section, type SectionLook, SECTIONS } from "./model.ts";

const MAIN_BRANCH = /^(main|master)$/;

// A card's tint of its section's colour, light enough that the card's text still reads on it in either appearance.
export const CARD_TINT = "14";

export interface Badge {
  key: string;
  text: string;
  icon: string;
  fg: string;
  bg: string;
  flexible: boolean;
}

export interface Subagent {
  child: AgentChild;
  workspaceId: string;
  focusId: string;
}

const timeText = (agent: Agent) => {
  const live = agent.status === "working" || agent.status === "needs_input";
  const start = (live && agent.sinceEpoch) || agent.lastActivityAt;
  return start ? fmtSpan(epoch() - start) : "";
};

// Badges as data, so a row shows only the ones it has (the runtime has no conditional views).
// A ForEach renders as a group whose own default layoutPriority wraps every row, overriding any
// priority set on a badge, so width is settled by `fixedSize` instead: fixed badges never truncate,
// flexible ones share what is left.
const badgesOf = (card: Card): Badge[] =>
  [
    card.subagents.length > 0 && {
      key: "subagents",
      text: String(card.subagents.length),
      icon: "person.2.fill",
      fg: SECTIONS.running.color,
      bg: `${SECTIONS.running.color}26`,
      flexible: false,
    },
    card.workspaceTitle && {
      key: "workspace",
      text: card.workspaceTitle,
      icon: "",
      fg: card.workspaceColor || "secondary",
      bg: card.workspaceColor ? `${card.workspaceColor}2e` : "#7f7f7f26",
      flexible: false,
    },
    card.branch && !MAIN_BRANCH.test(card.branch) && {
      key: "branch",
      text: card.branch,
      icon: "arrow.triangle.branch",
      fg: SECTIONS.running.color,
      bg: `${SECTIONS.running.color}1f`,
      flexible: true,
    },
    card.folder && card.folder !== card.workspaceTitle && {
      key: "folder",
      text: card.folder,
      icon: "folder",
      fg: "secondary",
      bg: "#7f7f7f1f",
      flexible: true,
    },
  ].filter((item) => typeof item === "object");

// A badge's icon is fixed for its key, so whether it has one is read once.
export const badge = (item: () => Badge) =>
  HStack({ spacing: 3 }, [
    ...(item().icon
      ? [
          Image(() => item().icon)
            .font(8)
            .color(() => item().fg),
        ]
      : []),
    Text(() => item().text)
      .font(10)
      .weight("medium")
      .color("secondary")
      .lineLimit(1)
      .truncation("tail"),
  ])
    .paddingHorizontal(6)
    .paddingVertical(2)
    .background(() => item().bg)
    .cornerRadius(5)
    .fixedSize(() => (item().flexible ? null : "horizontal"));

/**
 * One choice in a section's filter: a kind of card as its badge reads, and how many there are.
 */
export interface FilterChoice {
  key: string;
  text: string;
  /**
   * `#RRGGBB`, as the badge's.
   */
  color: string;
  icon: string;
  /**
   * None on a chip that isn't a kind, such as Clear.
   */
  count?: number;
}

// A kind's chip wears its badge, filled while it's picked; its icon and count are fixed for its key, so read once.
export const filterChip = (item: () => FilterChoice, picked: () => boolean, onTap: () => void) =>
  HStack({ spacing: 3 }, [
    ...(item().icon
      ? [
          Image(() => item().icon)
            .font(8)
            .color(() => item().color),
        ]
      : []),
    Text(() => item().text)
      .font(10)
      .weight("medium")
      .color(() => (picked() ? "primary" : "secondary"))
      .lineLimit(1),
    ...(item().count === undefined
      ? []
      : [
          Text(() => String(item().count ?? ""))
            .font(10)
            .monospaced()
            .color("tertiary"),
        ]),
  ])
    .paddingHorizontal(6)
    .paddingVertical(2)
    .background(() => `${item().color}${picked() ? "40" : "1a"}`)
    .cornerRadius(5)
    .hoverBackground(`${item().color}40`)
    .cursor("pointer")
    .fixedSize("horizontal")
    .onTap(onTap);

export interface FilterKind {
  text: string;
  color: string;
  icon?: string;
}

// The kinds among the items, most items first, so the same items draw the same chips.
const kindsOf = <Item>(items: readonly Item[], kindOf: (item: Item) => FilterKind | undefined): FilterChoice[] =>
  Object.values(
    items.reduce<Record<string, FilterChoice>>((kinds, item) => {
      const kind = kindOf(item);
      if (!kind) {
        return kinds;
      }
      const choice = kinds[kind.text] ?? { key: `kind:${kind.text}`, text: kind.text, color: kind.color, icon: kind.icon ?? "", count: 0 };
      return { ...kinds, [kind.text]: { ...choice, count: (choice.count ?? 0) + 1 } };
    }, {}),
  ).toSorted((left, right) => (right.count ?? 0) - (left.count ?? 0) || left.text.localeCompare(right.text));

const CLEAR: FilterChoice = { key: "clear", text: "Clear", color: "#7f7f7f", icon: "xmark" };

// The runtime has no wrapping layout and doesn't say how wide the sidebar is, so chips are packed into rows by an
// estimate, measured in cmux's default sidebar: about 5.5pt a character at 10pt, 30pt of padding, icon and gap a chip,
// and about 270pt across.
const ROW_WIDTH = 266;
const widthOf = (choice: FilterChoice) => (choice.text.length + String(choice.count ?? "").length) * 5.5 + 30;
const rowsOf = (choices: readonly FilterChoice[]): FilterChoice[][] =>
  choices.reduce<FilterChoice[][]>((rows, choice) => {
    const last = rows.at(-1);
    const used = (last ?? []).reduce((sum, item) => sum + widthOf(item), 0);
    return last && used + widthOf(choice) <= ROW_WIDTH ? [...rows.slice(0, -1), [...last, choice]] : [...rows, [choice]];
  }, []);

/**
 * A section's `filters` chips over any list: `shown` is what the picked kinds leave (an item with no kind only while
 * none is picked), and `view` draws the chips while there are two kinds or more.
 */
export const kindFilter = <Item>(items: () => Item[], kindOf: (item: Item) => FilterKind | undefined) => {
  const kinds = computed(() => kindsOf(items(), kindOf));
  const [picked, setPicked] = signal<readonly string[]>([]);
  // A kind picked that has since gone narrows nothing.
  const active = computed(() => picked().filter((text) => kinds().some((kind) => kind.text === text)));
  const shown = computed((): Item[] => {
    const on = active();
    return on.length ? items().filter((item) => on.includes(kindOf(item)?.text ?? "")) : items();
  });
  const toggle = (text: string) => setPicked(active().includes(text) ? active().filter((item) => item !== text) : [...active(), text]);
  const rows = computed(() => rowsOf(active().length ? [...kinds(), CLEAR] : kinds()));
  const view = () =>
    ForEach({ items: () => (kinds().length > 1 ? ["shown"] : []), key: (name) => name }, () =>
      VStack({ spacing: 4, alignment: "leading" }, [
        ForEach({ items: () => rows().map((row, index) => ({ key: String(index), row })), key: (row) => row.key }, (row) =>
          HStack({ spacing: 4 }, [
            ForEach({ items: () => row().row, key: (choice) => choice.key }, (choice) =>
              choice().key === CLEAR.key
                ? filterChip(choice, () => false, () => setPicked([]))
                : filterChip(choice, () => active().includes(choice().text), () => toggle(choice().text)),
            ),
            Spacer({ minLength: 0 }),
          ]),
        ),
      ]),
    );
  return { shown, active, view };
};

export const chip = (label: Binding<string>, active: () => boolean, onTap: () => void) =>
  Text(label)
    .font(11)
    .weight("semibold")
    .paddingHorizontal(8)
    .paddingVertical(3)
    .cornerRadius(6)
    .color(() => (active() ? "primary" : "tertiary"))
    .background(() => (active() ? "#7f7f7f3d" : null))
    .hoverBackground("#7f7f7f3d")
    .cursor("pointer")
    .fixedSize("horizontal")
    .onTap(onTap);

export const searchField = (placeholder: string, onEdit: (text: string) => void) =>
  // The runtime's TextField is borderless, so the box comes from this wrapper.
  HStack([
    HStack({ spacing: 6 }, [
      Image("magnifyingglass").font(12).color("secondary"),
      TextField("", { placeholder, autofocus: false, onEdit: (text) => onEdit(text ?? "") }),
    ])
      .paddingHorizontal(9)
      .paddingVertical(6)
      .background("#7f7f7f24")
      .cornerRadius(8)
      .frame({ maxWidth: "infinity" }),
  ]);

const lookOf = (section: Section | SectionLook): SectionLook =>
  typeof section === "string" ? SECTIONS[section] : section;

/**
 * Whether what it heads is open: right while closed, down while open.
 */
export const chevron = (open: () => boolean) =>
  Image(() => (open() ? "chevron.down" : "chevron.right"))
    .font(9)
    .weight("semibold")
    .color("tertiary");

export const sectionHeader = (
  section: Section | SectionLook,
  count: () => number,
  folded: () => boolean,
  onTap: () => void,
  pinned = false,
) => {
  const { label, color, icon } = lookOf(section);
  const row = HStack({ spacing: 5 }, [
    Image(icon).font(9).color(color).frame({ width: 12 }),
    Text(label).font(10).weight("bold").color("secondary"),
    Text(() => String(count()))
      .font(10)
      .monospaced()
      .color("tertiary"),
    Spacer(),
    // A section with nothing in it has nothing to fold, so it shows no chevron and ignores a tap.
    ...(pinned
      ? []
      : [
          ForEach({ items: () => (count() > 0 ? ["chevron"] : []), key: (name) => name }, () =>
            chevron(() => !folded()),
          ),
        ]),
  ])
    .paddingLeading(7)
    .paddingTrailing(10)
    .paddingTop(10)
    .paddingBottom(2)
    .frame({ maxWidth: "infinity" });
  return pinned
    ? row
    : row.cursor("pointer").onTap(() => {
        if (count() > 0) {
          onTap();
        }
      });
};

/**
 * One session as a card; a tap focuses its tab.
 */
export const cardRow = (card: () => Card) =>
  VStack({ spacing: 4 }, [
    HStack({ spacing: 8, alignment: "top" }, [
      Circle({ size: 6 })
        .fill(() => SECTIONS[card().section].color)
        .paddingTop(5),
      Text(() => card().title)
        .font(13)
        .weight("semibold")
        .color(() => (card().section === "idle" || card().section === "ended" ? "secondary" : "primary"))
        .lineLimit(2)
        .truncation("tail"),
      Spacer({ minLength: 4 }),
      Text(() => timeText(card().agent))
        .font(10)
        .monospaced()
        .color("tertiary")
        .fixedSize()
        .paddingTop(2),
    ]),
    HStack({ spacing: 4 }, [ForEach({ items: () => badgesOf(card()), key: (item) => item.key }, badge)])
      .paddingLeading(14)
      .frame({ maxWidth: "infinity" }),
    ForEach({ items: () => (card().summary ? [card().summary] : []), key: () => "summary" }, (summary) =>
      Text(() => summary())
        .font(11)
        .color("tertiary")
        .lineLimit(2)
        .truncation("tail")
        .paddingLeading(14),
    ),
  ])
    .paddingHorizontal(10)
    .paddingVertical(8)
    .cornerRadius(10)
    .background(() => (card().section === "needs" ? `${SECTIONS.needs.color}${CARD_TINT}` : "#7f7f7f0d"))
    .hoverBackground("#7f7f7f26")
    .cursor("pointer")
    .frame({ maxWidth: "infinity" })
    .onTap(() => jump(card().workspaceId, card().focusId));

export const subagentRow = (row: () => Subagent) => {
  const child = () => row().child;
  return HStack({ spacing: 6 }, [
    Text("└").font(10).monospaced().color("tertiary").fixedSize(),
    Circle({ size: 5 }).fill(SECTIONS.running.color),
    Text(() => child().label || "subagent")
      .font(11)
      .color("secondary")
      .lineLimit(1)
      .truncation("tail"),
    Spacer({ minLength: 0 }),
    Text(() => fmtSpan(epoch() - (child().startedEpoch ?? epoch())))
      .font(10)
      .monospaced()
      .color("tertiary")
      .fixedSize(),
  ])
    .paddingLeading(26)
    .paddingTrailing(10)
    .paddingVertical(2)
    .cornerRadius(6)
    .hoverBackground("#7f7f7f1c")
    .frame({ maxWidth: "infinity" })
    .onTap(() => jump(row().workspaceId, row().focusId));
};

export const tally = (section: Section | SectionLook, count: () => number) =>
  HStack({ spacing: 3 }, [
    Circle({ size: 5 }).fill(lookOf(section).color),
    Text(() => String(count()))
      .font(10)
      .weight("semibold")
      .monospaced()
      .color(() => (count() ? "secondary" : "quaternary")),
  ]).fixedSize();
