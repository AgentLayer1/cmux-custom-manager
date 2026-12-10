import { cardRow, chip, searchField, sectionHeader, type Subagent, subagentRow, tally } from "./components.ts";
import { agentCards, bySection, type Card, ORDER, type Section } from "./model.ts";
import { type HostSection, hostSection } from "./sections.ts";

interface HeaderEntry {
  key: string;
  kind: "header";
  section: Section;
  count: number;
}

interface CardEntry extends Card {
  kind: "card";
}

interface SubagentEntry extends Subagent {
  key: string;
  kind: "child";
}

type Entry = HeaderEntry | CardEntry | SubagentEntry;

export interface ManagerPage {
  /**
   * Names the page for `page`; `sessions` is taken by the manager's own.
   */
  id: string;
  label: string;
  /**
   * Built each time the page is shown, so leaving it disposes what it built.
   */
  view: () => View;
}

export interface ManagerShelf {
  /**
   * Names the shelf for the switch a host's search-row button calls.
   */
  id: string;
  /**
   * The search field's hint while the shelf shows.
   */
  placeholder: string;
  /**
   * Built each time the shelf opens, under the search row in place of the sessions; it gets what's typed there.
   */
  view: (query: () => string) => View;
}

/**
 * What a host's search-row buttons get: which shelf shows now, and a switch that opens one or goes back to the sessions.
 */
export interface ShelfSwitch {
  readonly shown: () => string | undefined;
  readonly toggle: (id: string) => void;
}

export interface ManagerOptions {
  /**
   * Drawn in place of the Manager icon and title, beside the tallies: where a host puts its own tabs.
   */
  header?: View;
  /**
   * Drawn at the right end of the header row, after the tallies: where a host puts a button of its own.
   */
  trailing?: View;
  /**
   * Sections of the host's own, drawn above Needs you in this order and tallied first in the header row: sessions
   * waiting to start, say.
   */
  sections?: HostSection[];
  /**
   * Sessions it returns true for are left out of the manager: its sections, tallies and search.
   */
  exclude?: (card: Card) => boolean;
  /**
   * Pages of the host's own, tabbed after Sessions under the header row. The header and its tallies stay on every page.
   */
  pages?: ManagerPage[];
  /**
   * The page to open on, by id; Sessions when absent or unknown.
   */
  page?: string;
  /**
   * Built at the end of the sessions search row each time it's shown: where a host puts buttons of its own. A button
   * can open one of the host's `shelves` with the switch it's given.
   */
  searchTrailing?: (shelf: ShelfSwitch) => View;
  /**
   * The sessions search field's hint; "Search sessions…" when absent. A row of the host's buttons leaves the field
   * narrow, so a shorter one keeps it whole.
   */
  searchPlaceholder?: string;
  /**
   * Views of the host's own that a search-row button swaps in for the sessions, under the same search row (its goals
   * beside its tasks, say). The header and its tallies stay; the button again goes back.
   */
  shelves?: ManagerShelf[];
}

const SESSIONS = "sessions";

/**
 * The whole Manager panel. Each call owns its search and folded sections.
 */
export const manager = ({
  header,
  trailing,
  sections: hosted = [],
  exclude,
  pages = [],
  page: start,
  searchTrailing,
  shelves = [],
  searchPlaceholder = "Search sessions…",
}: ManagerOptions = {}) => {
  const [query, setQuery] = signal("");
  const [page, setPage] = signal(pages.find((item) => item.id === start)?.id ?? SESSIONS);
  const [shelf, setShelf] = signal<string | undefined>(undefined);
  // The search box is rebuilt empty on coming back to Sessions, so the query starts over with it, and a shelf left
  // open closes: the Sessions tab shows the sessions.
  const showPage = (id: string) => {
    setQuery("");
    setShelf(undefined);
    setPage(id);
  };
  const shelfSwitch: ShelfSwitch = {
    shown: shelf,
    toggle: (id) => {
      setQuery("");
      setShelf(shelf() === id ? undefined : id);
    },
  };
  const [collapsed, setCollapsed] = signal<Section[]>(["ended"]);

  const toggleSection = (section: Section) =>
    setCollapsed(collapsed().includes(section) ? collapsed().filter((name) => name !== section) : [...collapsed(), section]);

  const kept = computed(() => (exclude ? agentCards().filter((card) => !exclude(card)) : agentCards()));

  const cards = computed(() => {
    const tokens = query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return kept()
      .filter((card) => {
        const haystack = [card.title, card.searchText, card.workspaceTitle, card.group, card.folder, card.branch]
          .join(" ")
          .toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      });
  });

  const sections = computed(() => bySection(cards()));
  const added = hosted.map((section) => hostSection(section, query));
  const cardsShown = () => added.some(({ cards }) => cards().length > 0);

  const entries = computed((): Entry[] =>
    ORDER.flatMap((section): Entry[] => {
      const list = sections()[section];
      if (list.length === 0) {
        return [];
      }
      const header: HeaderEntry = { key: `h:${section}`, kind: "header", section, count: list.length };
      if (collapsed().includes(section)) {
        return [header];
      }
      return [
        header,
        ...list.flatMap((card): Entry[] => [
          { ...card, kind: "card" },
          ...card.subagents.map(
            (child): SubagentEntry => ({
              key: `c:${card.key}:${child.id}`,
              kind: "child",
              child,
              workspaceId: card.workspaceId,
              focusId: card.focusId,
            }),
          ),
        ]),
      ];
    }),
  );

  // ForEach builds a row once per key, and every key starts with its kind, so a row's entry never
  // changes kind and the narrowed accessor stays true.
  const row = (entry: () => Entry) => {
    switch (entry().kind) {
      case "header": {
        const header = entry as () => HeaderEntry;
        const { section } = header();
        return sectionHeader(
          section,
          () => header().count,
          () => collapsed().includes(section),
          () => toggleSection(section),
        );
      }
      case "card":
        return cardRow(entry as () => CardEntry);
      case "child":
        return subagentRow(entry as () => SubagentEntry);
    }
  };

  const searchRow = (placeholder: string) =>
    searchTrailing
      ? HStack({ spacing: 4 }, [searchField(placeholder, setQuery), searchTrailing(shelfSwitch)])
      : searchField(placeholder, setQuery);

  const sessionsList = () =>
    VStack({ spacing: 4 }, [
      searchRow(searchPlaceholder),

      VStack({ spacing: 4 }, [
        ...added.map(({ view }) => view()),
        ForEach({ items: entries, key: (entry) => entry.key }, row),
      ]),

      Text(() => {
        if (entries().length > 0) {
          return "";
        }
        if (query().trim()) {
          return cardsShown() ? "" : "No matches.";
        }
        return "No agents running in cmux.";
      })
        .font(11)
        .color("tertiary")
        .paddingHorizontal(10)
        .paddingTop(10),
    ]);

  // Keyed by shelf, so opening one builds it fresh with an empty search, and going back rebuilds the sessions.
  const sessions = () =>
    VStack({ spacing: 4 }, [
      ForEach({ items: () => [shelves.find((item) => item.id === shelf())?.id ?? SESSIONS], key: (id) => id }, (id) => {
        const open = shelves.find((item) => item.id === id());
        return open ? VStack({ spacing: 4 }, [searchRow(open.placeholder), open.view(query)]) : sessionsList();
      }),
    ]);

  return VStack({ spacing: 8 }, [
    HStack({ spacing: 8 }, [
      header ??
        HStack({ spacing: 6 }, [
          Image("square.grid.2x2").font(12).color("accent"),
          Text("Manager").font(13).weight("semibold"),
        ]).fixedSize(),
      Spacer({ minLength: 0 }),
      HStack(
        { spacing: 7 },
        [
          ...added.map(({ look, count }) => tally(look, count)),
          ...ORDER.filter((section) => section !== "ended").map((section) => tally(section, () => sections()[section].length)),
        ],
      ).fixedSize(),
      ...(trailing ? [trailing] : []),
    ]),

    ...(pages.length
      ? [
          HStack({ spacing: 4 }, [
            ...[{ id: SESSIONS, label: "Sessions" }, ...pages].map((tab) =>
              chip(
                tab.label,
                () => page() === tab.id,
                () => showPage(tab.id),
              ),
            ),
            Spacer({ minLength: 0 }),
          ]),
        ]
      : []),

    // Keyed by page, so leaving one disposes it and coming back builds it fresh.
    ForEach({ items: () => [page()], key: (id) => id }, (id) =>
      (pages.find((item) => item.id === id())?.view ?? sessions)(),
    ),
    Spacer(),
  ]).paddingHorizontal(6);
};
