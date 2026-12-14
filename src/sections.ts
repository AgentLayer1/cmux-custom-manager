import { badge, CARD_TINT, chevron, type FilterChoice, filterChip, sectionHeader } from "./components.ts";

export interface CardBadge {
  text: string;
  /**
   * `#RRGGBB`: its icon, and the fill a tint of it.
   */
  color: string;
  /**
   * An SF Symbol before the text; none when absent, the tint alone carrying the colour.
   */
  icon?: string;
}

/**
 * One item in a host's section, drawn like a session card.
 */
export interface SectionCard {
  key: string;
  title: string;
  /**
   * Where a session card shows its time, right of the title: an estimate, say.
   */
  span?: string;
  badges?: CardBadge[];
  /**
   * A line under the badges while the card is closed, like a session card's summary.
   */
  summary?: string;
  /**
   * More words the search box matches, beside the title and badges.
   */
  searchText?: string;
  /**
   * Drawn under the badges while the card is expanded: its details, and the host's buttons.
   */
  body?: () => View;
}

interface SectionHead {
  label: string;
  /**
   * An SF Symbol, drawn before the label in the section's colour.
   */
  icon: string;
  color: string;
  /**
   * Whether the section is folded: a value, or a getter the fold follows until the header is tapped. It starts open.
   */
  folded?: boolean | (() => boolean);
  /**
   * Always open: its header has no chevron and does nothing when tapped, and `folded` is ignored.
   */
  pinned?: boolean;
}

interface SectionCards {
  cards: () => SectionCard[];
  /**
   * The count in the header and the tally; the number of cards shown when absent.
   */
  count?: () => number;
  /**
   * Whether the first card starts expanded, with the next one opening when it leaves. True unless set false.
   */
  expandFirst?: boolean;
  /**
   * Chips over the open section, one per kind of card (its first badge), to narrow it to the kinds picked; none picked
   * shows all. Drawn only while there are two kinds or more.
   */
  filters?: boolean;
  /**
   * The host's own view, pinned under the header above the cards: always shown, folded or not, never counted, and
   * enough to show the section with no cards.
   */
  lead?: () => View;
}

interface SectionContent {
  count: () => number;
  /**
   * The host's own view under the section's header, drawn while the section is open.
   */
  content: () => View;
}

/**
 * A section a host adds above Needs you, headed like the manager's own: cards the manager draws, or the host's own view.
 * It's hidden while its count is 0.
 */
export type HostSection = SectionHead & (SectionCards | SectionContent);

// The runtime has no conditional view, so one is a list of one item or none.
const when = (show: () => boolean, build: () => View) =>
  ForEach({ items: () => (show() ? ["shown"] : []), key: (name) => name }, build);

const tokensOf = (query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);

const matches = (card: SectionCard, tokens: string[]) => {
  const haystack = [card.title, card.searchText ?? "", ...(card.badges ?? []).map(({ text }) => text)]
    .join(" ")
    .toLowerCase();
  return tokens.every((token) => haystack.includes(token));
};

const sectionCard = (card: () => SectionCard, color: string, expanded: () => boolean, onToggle: () => void) =>
  VStack({ spacing: 4, alignment: "leading" }, [
    VStack({ spacing: 4, alignment: "leading" }, [
      HStack({ spacing: 8, alignment: "top" }, [
        Circle({ size: 6 }).fill(color).paddingTop(5),
        Text(() => card().title)
          .font(13)
          .weight("semibold")
          .lineLimit(2)
          .truncation("tail"),
        Spacer({ minLength: 4 }),
        Text(() => card().span ?? "")
          .font(10)
          .monospaced()
          .color("tertiary")
          .fixedSize()
          .paddingTop(2),
        // Says the card opens and closes, as a section header's does; a card with no body has nothing to open.
        when(
          () => Boolean(card().body),
          () => chevron(expanded).paddingTop(3),
        ),
      ]),
      HStack({ spacing: 4 }, [
        ForEach(
          {
            items: () =>
              (card().badges ?? []).map(({ text, color: tint, icon }, index) => ({
                key: `${index}:${text}`,
                text,
                icon: icon ?? "",
                fg: tint,
                bg: `${tint}26`,
                flexible: false,
              })),
            key: (entry) => entry.key,
          },
          badge,
        ),
      ])
        .paddingLeading(14)
        .frame({ maxWidth: "infinity", alignment: "leading" }),
      when(
        () => !expanded() && Boolean(card().summary),
        () =>
          Text(() => card().summary ?? "")
            .font(11)
            .color("tertiary")
            .lineLimit(2)
            .truncation("tail")
            .paddingLeading(14),
      ),
    ])
      .frame({ maxWidth: "infinity", alignment: "leading" })
      .cursor("pointer")
      .onTap(onToggle),
    when(
      () => expanded() && Boolean(card().body),
      () => (card().body?.() ?? VStack([])).paddingLeading(14).paddingTop(2),
    ),
  ])
    .paddingHorizontal(10)
    .paddingVertical(8)
    .cornerRadius(10)
    .background(() => `${color}${expanded() ? "1f" : CARD_TINT}`)
    .frame({ maxWidth: "infinity", alignment: "leading" });

// A card the operator closed by hand stays closed until they open another.
const CLOSED = "";

const kindOf = (card: SectionCard): string => card.badges?.[0]?.text ?? "";

// The kinds among the cards, most cards first, so the same cards draw the same chips.
const kindsOf = (cards: readonly SectionCard[]): FilterChoice[] =>
  Object.values(
    cards.reduce<Record<string, FilterChoice>>((kinds, card) => {
      const first = card.badges?.[0];
      if (!first) {
        return kinds;
      }
      const seen = kinds[first.text];
      const choice = seen ?? { key: `kind:${first.text}`, text: first.text, color: first.color, icon: first.icon ?? "", count: 0 };
      return { ...kinds, [first.text]: { ...choice, count: (choice.count ?? 0) + 1 } };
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

const cardList = (section: SectionHead & SectionCards, query: () => string) => {
  const matched = computed(() => {
    const tokens = tokensOf(query());
    return section.cards().filter((card) => matches(card, tokens));
  });
  const kinds = computed(() => (section.filters ? kindsOf(matched()) : []));
  const [kindsPicked, setKindsPicked] = signal<readonly string[]>([]);
  // A kind picked that has since gone narrows nothing.
  const active = computed(() => kindsPicked().filter((text) => kinds().some((kind) => kind.text === text)));
  const shown = computed(() => {
    const on = active();
    return on.length ? matched().filter((card) => on.includes(kindOf(card))) : matched();
  });
  const toggle = (text: string) =>
    setKindsPicked(active().includes(text) ? active().filter((item) => item !== text) : [...active(), text]);
  const filterRows = computed(() => rowsOf(active().length ? [...kinds(), CLEAR] : kinds()));
  const filterView = () =>
    when(
      () => kinds().length > 1,
      () =>
        VStack({ spacing: 4, alignment: "leading" }, [
          ForEach({ items: () => filterRows().map((row, index) => ({ key: String(index), row })), key: (row) => row.key }, (row) =>
            HStack({ spacing: 4 }, [
              ForEach({ items: () => row().row, key: (choice) => choice.key }, (choice) =>
                choice().key === CLEAR.key
                  ? filterChip(choice, () => false, () => setKindsPicked([]))
                  : filterChip(choice, () => active().includes(choice().text), () => toggle(choice().text)),
              ),
              Spacer({ minLength: 0 }),
            ]),
          ),
        ]),
    );
  // null until the operator picks a card; then the key they picked, or CLOSED.
  const [picked, setPicked] = signal<string | null>(null);
  const openKey = computed(() => {
    const list = shown();
    const choice = picked();
    if (choice !== null && list.some((card) => card.key === choice)) {
      return choice;
    }
    if (choice === CLOSED || section.expandFirst === false) {
      return CLOSED;
    }
    return list[0]?.key ?? CLOSED;
  });
  const view = () =>
    VStack({ spacing: 4 }, [
      filterView(),
      ForEach({ items: shown, key: (card) => card.key }, (card) =>
        sectionCard(
          card,
          section.color,
          () => openKey() === card().key,
          () => setPicked(openKey() === card().key ? CLOSED : card().key),
        ),
      ),
    ]);
  return { shown, count: section.count ?? (() => matched().length), view };
};

/**
 * A host's section as the manager draws it: its look and count for the header row's tally, the cards the search left
 * in it, and a builder for its view, whose fold and open card outlast a rebuild.
 */
export const hostSection = (section: HostSection, query: () => string) => {
  const [tapped, setTapped] = signal<boolean | null>(null);
  const given = section.folded;
  const folded = () => !section.pinned && (tapped() ?? (typeof given === "function" ? given() : (given ?? false)));
  const { shown, count, view: body } =
    "content" in section ? { shown: () => [], count: section.count, view: section.content } : cardList(section, query);
  const lead = "lead" in section ? section.lead : undefined;
  const view = () =>
    when(
      () => count() > 0 || lead !== undefined,
      () =>
        VStack({ spacing: 4 }, [
          sectionHeader(section, count, folded, () => setTapped(!folded()), section.pinned === true),
          ...(lead ? [lead()] : []),
          when(() => !folded(), body),
        ]),
    );
  return { look: section, count, cards: shown, view };
};
