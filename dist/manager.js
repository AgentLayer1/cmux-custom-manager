/*
 * cmux Manager · v0.8.0 (1)
 * Every coding agent in cmux, sorted by what needs you.
 *
 *   NEEDS YOU   waiting on input, or a finished turn you haven't looked at
 *   RUNNING     working, or one of its subagents still is
 *   RECENT      idle for under an hour
 *   IDLE        idle for over an hour
 *   ENDED       ended in the last 24 hours (collapsed)
 *
 * Install   bun run install:cmux                       from a clone: checks, validates, installs
 *           cp dist/manager.js ~/.config/cmux/sidebars/manager.js
 * Open      cmux right-sidebar set custom manager      side panel, resizable
 *           cmux sidebar open manager                  pane tab
 * Check     cmux sidebar validate manager
 *
 * All state is cmux's own (workspaces[].agents[], children[], tabs[]); this file only draws it.
 * Built from src/, where the comments explaining the code live.
 *
 * https://github.com/AgentLayer1/cmux-custom-manager · MIT © 2026 AgentLayer
 */

// src/model.ts
var RECENT_SECS = 60 * 60;
var ENDED_SECS = 24 * 60 * 60;
var SECTIONS = {
  needs: { label: "NEEDS YOU", color: "#DB7100", icon: "hand.raised.fill" },
  running: { label: "RUNNING", color: "#1F9D44", icon: "play.fill" },
  recent: { label: "RECENT", color: "#0A84FF", icon: "clock.fill" },
  idle: { label: "IDLE", color: "#8E8E93", icon: "moon.zzz.fill" },
  ended: { label: "ENDED", color: "#8E8E9366", icon: "stop.fill" }
};
var ORDER = Object.keys(SECTIONS);
var epoch = () => data.clock()?.epoch ?? 0;
var minute = computed(() => Math.floor(epoch() / 60));
var fmtSpan = (secs) => {
  const total = Math.max(0, Math.floor(secs));
  if (total < 60) {
    return `${total}s`;
  }
  const minutes = Math.floor(total / 60);
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ${String(minutes % 60).padStart(2, "0")}m` : `${Math.floor(hours / 24)}d`;
};
var lastSegment = (path) => path.split("/").filter(Boolean).at(-1) ?? "";
var isProse = (text) => !!text && !text.trimStart().startsWith("<");
var sectionOf = (agent, subagents, unread, now) => {
  if (agent.status === "needs_input") {
    return "needs";
  }
  if (agent.status === "working" || subagents.length > 0) {
    return "running";
  }
  if (agent.status === "ended") {
    return now - (agent.lastActivityAt ?? 0) <= ENDED_SECS ? "ended" : null;
  }
  if (unread) {
    return "needs";
  }
  return now - (agent.lastActivityAt ?? 0) <= RECENT_SECS ? "recent" : "idle";
};
var agentCards = computed(() => {
  const now = minute() * 60;
  const groupNames = new Map((data.groups() ?? []).map((group) => [group.id, group.name]));
  return (data.workspaces() ?? []).flatMap((workspace) => (workspace.agents ?? []).flatMap((agent) => {
    const tab = (workspace.tabs ?? []).find((item) => item.id === agent.panelId);
    const subagents = (agent.children ?? []).filter((child) => child.running);
    const section = sectionOf(agent, subagents, Boolean(tab?.hasUnread), now);
    if (section === null) {
      return [];
    }
    const title = tab?.title || agent.title || agent.name;
    const prompts = [tab?.latestPrompt, agent.title].filter(isProse);
    const groupId = workspace.group ?? "";
    return [
      {
        key: `${workspace.id}:${agent.id}`,
        section,
        agent,
        subagents,
        workspaceId: workspace.id,
        workspaceTitle: workspace.title ?? "",
        workspaceColor: workspace.color ?? "",
        focusId: tab?.surfaceId ?? "",
        groupId,
        group: groupNames.get(groupId) ?? "",
        folder: lastSegment(agent.directory ?? tab?.directory ?? workspace.directory),
        branch: tab?.branch ?? workspace.branch ?? "",
        title,
        summary: prompts.find((text) => text !== title) ?? "",
        searchText: prompts.join(" ")
      }
    ];
  }));
});
var needsInputThenNewest = (first, second) => Number(second.agent.status === "needs_input") - Number(first.agent.status === "needs_input") || (second.agent.lastActivityAt ?? 0) - (first.agent.lastActivityAt ?? 0);
var bySection = (cards) => Object.fromEntries(ORDER.map((section) => [section, cards.filter((card) => card.section === section).toSorted(needsInputThenNewest)]));
var jump = (workspaceId, focusId) => focusId ? cmux("surface.focus", { surface_id: focusId, workspace_id: workspaceId }) : cmux("workspace.select", { workspace_id: workspaceId });

// src/components.ts
var MAIN_BRANCH = /^(main|master)$/;
var CARD_TINT = "14";
var timeText = (agent) => {
  const live = agent.status === "working" || agent.status === "needs_input";
  const start = live && agent.sinceEpoch || agent.lastActivityAt;
  return start ? fmtSpan(epoch() - start) : "";
};
var badgesOf = (card) => [
  card.subagents.length > 0 && {
    key: "subagents",
    text: String(card.subagents.length),
    icon: "person.2.fill",
    fg: SECTIONS.running.color,
    bg: `${SECTIONS.running.color}26`,
    flexible: false
  },
  card.workspaceTitle && {
    key: "workspace",
    text: card.workspaceTitle,
    icon: "",
    fg: card.workspaceColor || "secondary",
    bg: card.workspaceColor ? `${card.workspaceColor}2e` : "#7f7f7f26",
    flexible: false
  },
  card.branch && !MAIN_BRANCH.test(card.branch) && {
    key: "branch",
    text: card.branch,
    icon: "arrow.triangle.branch",
    fg: SECTIONS.running.color,
    bg: `${SECTIONS.running.color}1f`,
    flexible: true
  },
  card.folder && card.folder !== card.workspaceTitle && {
    key: "folder",
    text: card.folder,
    icon: "folder",
    fg: "secondary",
    bg: "#7f7f7f1f",
    flexible: true
  }
].filter((item) => typeof item === "object");
var badge = (item) => HStack({ spacing: 3 }, [
  ...item().icon ? [
    Image(() => item().icon).font(8).color(() => item().fg)
  ] : [],
  Text(() => item().text).font(10).weight("medium").color("secondary").lineLimit(1).truncation("tail")
]).paddingHorizontal(6).paddingVertical(2).background(() => item().bg).cornerRadius(5).fixedSize(() => item().flexible ? null : "horizontal");
var filterChip = (item, picked, onTap) => HStack({ spacing: 3 }, [
  ...item().icon ? [
    Image(() => item().icon).font(8).color(() => item().color)
  ] : [],
  Text(() => item().text).font(10).weight("medium").color(() => picked() ? "primary" : "secondary").lineLimit(1),
  ...item().count === undefined ? [] : [
    Text(() => String(item().count ?? "")).font(10).monospaced().color("tertiary")
  ]
]).paddingHorizontal(6).paddingVertical(2).background(() => `${item().color}${picked() ? "40" : "1a"}`).cornerRadius(5).hoverBackground(`${item().color}40`).cursor("pointer").fixedSize("horizontal").onTap(onTap);
var kindsOf = (items, kindOf) => Object.values(items.reduce((kinds, item) => {
  const kind = kindOf(item);
  if (!kind) {
    return kinds;
  }
  const choice = kinds[kind.text] ?? { key: `kind:${kind.text}`, text: kind.text, color: kind.color, icon: kind.icon ?? "", count: 0 };
  return { ...kinds, [kind.text]: { ...choice, count: (choice.count ?? 0) + 1 } };
}, {})).toSorted((left, right) => (right.count ?? 0) - (left.count ?? 0) || left.text.localeCompare(right.text));
var CLEAR = { key: "clear", text: "Clear", color: "#7f7f7f", icon: "xmark" };
var ROW_WIDTH = 266;
var widthOf = (choice) => (choice.text.length + String(choice.count ?? "").length) * 5.5 + 30;
var rowsOf = (choices) => choices.reduce((rows, choice) => {
  const last = rows.at(-1);
  const used = (last ?? []).reduce((sum, item) => sum + widthOf(item), 0);
  return last && used + widthOf(choice) <= ROW_WIDTH ? [...rows.slice(0, -1), [...last, choice]] : [...rows, [choice]];
}, []);
var kindFilter = (items, kindOf) => {
  const kinds = computed(() => kindsOf(items(), kindOf));
  const [picked, setPicked] = signal([]);
  const active = computed(() => picked().filter((text) => kinds().some((kind) => kind.text === text)));
  const shown = computed(() => {
    const on = active();
    return on.length ? items().filter((item) => on.includes(kindOf(item)?.text ?? "")) : items();
  });
  const toggle = (text) => setPicked(active().includes(text) ? active().filter((item) => item !== text) : [...active(), text]);
  const rows = computed(() => rowsOf(active().length ? [...kinds(), CLEAR] : kinds()));
  const view = () => ForEach({ items: () => kinds().length > 1 ? ["shown"] : [], key: (name) => name }, () => VStack({ spacing: 4, alignment: "leading" }, [
    ForEach({ items: () => rows().map((row, index) => ({ key: String(index), row })), key: (row) => row.key }, (row) => HStack({ spacing: 4 }, [
      ForEach({ items: () => row().row, key: (choice) => choice.key }, (choice) => choice().key === CLEAR.key ? filterChip(choice, () => false, () => setPicked([])) : filterChip(choice, () => active().includes(choice().text), () => toggle(choice().text))),
      Spacer({ minLength: 0 })
    ]))
  ]));
  return { shown, active, view };
};
var chip = (label, active, onTap) => Text(label).font(11).weight("semibold").paddingHorizontal(8).paddingVertical(3).cornerRadius(6).color(() => active() ? "primary" : "tertiary").background(() => active() ? "#7f7f7f3d" : null).hoverBackground("#7f7f7f3d").cursor("pointer").fixedSize("horizontal").onTap(onTap);
var searchField = (placeholder, onEdit) => HStack([
  HStack({ spacing: 6 }, [
    Image("magnifyingglass").font(12).color("secondary"),
    TextField("", { placeholder, autofocus: false, onEdit: (text) => onEdit(text ?? "") })
  ]).paddingHorizontal(9).paddingVertical(6).background("#7f7f7f24").cornerRadius(8).frame({ maxWidth: "infinity" })
]);
var lookOf = (section) => typeof section === "string" ? SECTIONS[section] : section;
var chevron = (open) => Image(() => open() ? "chevron.down" : "chevron.right").font(9).weight("semibold").color("tertiary");
var sectionHeader = (section, count, folded, onTap, pinned = false) => {
  const { label, color, icon } = lookOf(section);
  const row = HStack({ spacing: 5 }, [
    Image(icon).font(9).color(color).frame({ width: 12 }),
    Text(label).font(10).weight("bold").color("secondary"),
    Text(() => String(count())).font(10).monospaced().color("tertiary"),
    Spacer(),
    ...pinned ? [] : [
      ForEach({ items: () => count() > 0 ? ["chevron"] : [], key: (name) => name }, () => chevron(() => !folded()))
    ]
  ]).paddingLeading(7).paddingTrailing(10).paddingTop(10).paddingBottom(2).frame({ maxWidth: "infinity" });
  return pinned ? row : row.cursor("pointer").onTap(() => {
    if (count() > 0) {
      onTap();
    }
  });
};
var cardRow = (card) => VStack({ spacing: 4 }, [
  HStack({ spacing: 8, alignment: "top" }, [
    Circle({ size: 6 }).fill(() => SECTIONS[card().section].color).paddingTop(5),
    Text(() => card().title).font(13).weight("semibold").color(() => card().section === "idle" || card().section === "ended" ? "secondary" : "primary").lineLimit(2).truncation("tail"),
    Spacer({ minLength: 4 }),
    Text(() => timeText(card().agent)).font(10).monospaced().color("tertiary").fixedSize().paddingTop(2)
  ]),
  HStack({ spacing: 4 }, [ForEach({ items: () => badgesOf(card()), key: (item) => item.key }, badge)]).paddingLeading(14).frame({ maxWidth: "infinity" }),
  ForEach({ items: () => card().summary ? [card().summary] : [], key: () => "summary" }, (summary) => Text(() => summary()).font(11).color("tertiary").lineLimit(2).truncation("tail").paddingLeading(14))
]).paddingHorizontal(10).paddingVertical(8).cornerRadius(10).background(() => card().section === "needs" ? `${SECTIONS.needs.color}${CARD_TINT}` : "#7f7f7f0d").hoverBackground("#7f7f7f26").cursor("pointer").frame({ maxWidth: "infinity" }).onTap(() => jump(card().workspaceId, card().focusId));
var subagentRow = (row) => {
  const child = () => row().child;
  return HStack({ spacing: 6 }, [
    Text("└").font(10).monospaced().color("tertiary").fixedSize(),
    Circle({ size: 5 }).fill(SECTIONS.running.color),
    Text(() => child().label || "subagent").font(11).color("secondary").lineLimit(1).truncation("tail"),
    Spacer({ minLength: 0 }),
    Text(() => fmtSpan(epoch() - (child().startedEpoch ?? epoch()))).font(10).monospaced().color("tertiary").fixedSize()
  ]).paddingLeading(26).paddingTrailing(10).paddingVertical(2).cornerRadius(6).hoverBackground("#7f7f7f1c").frame({ maxWidth: "infinity" }).onTap(() => jump(row().workspaceId, row().focusId));
};
var tally = (section, count) => HStack({ spacing: 3 }, [
  Circle({ size: 5 }).fill(lookOf(section).color),
  Text(() => String(count())).font(10).weight("semibold").monospaced().color(() => count() ? "secondary" : "quaternary")
]).fixedSize();

// src/sections.ts
var when = (show, build) => ForEach({ items: () => show() ? ["shown"] : [], key: (name) => name }, build);
var tokensOf = (query) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);
var matches = (card, tokens) => {
  const haystack = [card.title, card.searchText ?? "", ...(card.badges ?? []).map(({ text }) => text)].join(" ").toLowerCase();
  return tokens.every((token) => haystack.includes(token));
};
var sectionCard = (card, color, expanded, onToggle) => VStack({ spacing: 4, alignment: "leading" }, [
  VStack({ spacing: 4, alignment: "leading" }, [
    HStack({ spacing: 8, alignment: "top" }, [
      Circle({ size: 6 }).fill(color).paddingTop(5),
      Text(() => card().title).font(13).weight("semibold").lineLimit(2).truncation("tail"),
      Spacer({ minLength: 4 }),
      Text(() => card().span ?? "").font(10).monospaced().color("tertiary").fixedSize().paddingTop(2),
      when(() => Boolean(card().body), () => chevron(expanded).paddingTop(3))
    ]),
    HStack({ spacing: 4 }, [
      ForEach({
        items: () => (card().badges ?? []).map(({ text, color: tint, icon }, index) => ({
          key: `${index}:${text}`,
          text,
          icon: icon ?? "",
          fg: tint,
          bg: `${tint}26`,
          flexible: false
        })),
        key: (entry) => entry.key
      }, badge)
    ]).paddingLeading(14).frame({ maxWidth: "infinity", alignment: "leading" }),
    when(() => !expanded() && Boolean(card().summary), () => Text(() => card().summary ?? "").font(11).color("tertiary").lineLimit(2).truncation("tail").paddingLeading(14))
  ]).frame({ maxWidth: "infinity", alignment: "leading" }).cursor("pointer").onTap(onToggle),
  when(() => expanded() && Boolean(card().body), () => (card().body?.() ?? VStack([])).paddingLeading(14).paddingTop(2))
]).paddingHorizontal(10).paddingVertical(8).cornerRadius(10).background(() => `${color}${expanded() ? "1f" : CARD_TINT}`).frame({ maxWidth: "infinity", alignment: "leading" });
var CLOSED = "";
var cardList = (section, query) => {
  const matched = computed(() => {
    const tokens = tokensOf(query());
    return section.cards().filter((card) => matches(card, tokens));
  });
  const kindOf = (card) => section.filters ? card.badges?.[0] : undefined;
  const { shown, view: filterView } = kindFilter(matched, kindOf);
  const [picked, setPicked] = signal(null);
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
  const view = () => VStack({ spacing: 4 }, [
    filterView(),
    ForEach({ items: shown, key: (card) => card.key }, (card) => sectionCard(card, section.color, () => openKey() === card().key, () => setPicked(openKey() === card().key ? CLOSED : card().key)))
  ]);
  return { shown, count: section.count ?? (() => matched().length), view };
};
var hostSection = (section, query) => {
  const [tapped, setTapped] = signal(null);
  const given = section.folded;
  const folded = () => !section.pinned && (tapped() ?? (typeof given === "function" ? given() : given ?? false));
  const { shown, count, view: body } = "content" in section ? { shown: () => [], count: section.count, view: section.content } : cardList(section, query);
  const lead = "lead" in section ? section.lead : undefined;
  const view = () => when(() => count() > 0 || lead !== undefined, () => VStack({ spacing: 4 }, [
    sectionHeader(section, count, folded, () => setTapped(!folded()), section.pinned === true),
    ...lead ? [lead()] : [],
    when(() => !folded(), body)
  ]));
  return { look: section, count, cards: shown, view };
};

// src/manager.ts
var SESSIONS = "sessions";
var manager = ({
  header,
  trailing,
  sections: hosted = [],
  exclude,
  pages = [],
  page: start,
  searchTrailing,
  shelves = [],
  searchPlaceholder = "Search sessions…"
} = {}) => {
  const [query, setQuery] = signal("");
  const [page, setPage] = signal(pages.find((item) => item.id === start)?.id ?? SESSIONS);
  const [shelf, setShelf] = signal(undefined);
  const showPage = (id) => {
    setQuery("");
    setShelf(undefined);
    setPage(id);
  };
  const shelfSwitch = {
    shown: shelf,
    toggle: (id) => {
      setQuery("");
      setShelf(shelf() === id ? undefined : id);
    }
  };
  const [collapsed, setCollapsed] = signal(["ended"]);
  const toggleSection = (section) => setCollapsed(collapsed().includes(section) ? collapsed().filter((name) => name !== section) : [...collapsed(), section]);
  const kept = computed(() => exclude ? agentCards().filter((card) => !exclude(card)) : agentCards());
  const cards = computed(() => {
    const tokens = query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return kept().filter((card) => {
      const haystack = [card.title, card.searchText, card.workspaceTitle, card.group, card.folder, card.branch].join(" ").toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  });
  const sections = computed(() => bySection(cards()));
  const added = hosted.map((section) => hostSection(section, query));
  const cardsShown = () => added.some(({ cards }) => cards().length > 0);
  const entries = computed(() => ORDER.flatMap((section) => {
    const list = sections()[section];
    if (list.length === 0) {
      return [];
    }
    const header = { key: `h:${section}`, kind: "header", section, count: list.length };
    if (collapsed().includes(section)) {
      return [header];
    }
    return [
      header,
      ...list.flatMap((card) => [
        { ...card, kind: "card" },
        ...card.subagents.map((child) => ({
          key: `c:${card.key}:${child.id}`,
          kind: "child",
          child,
          workspaceId: card.workspaceId,
          focusId: card.focusId
        }))
      ])
    ];
  }));
  const row = (entry) => {
    switch (entry().kind) {
      case "header": {
        const header = entry;
        const { section } = header();
        return sectionHeader(section, () => header().count, () => collapsed().includes(section), () => toggleSection(section));
      }
      case "card":
        return cardRow(entry);
      case "child":
        return subagentRow(entry);
    }
  };
  const searchRow = (placeholder) => searchTrailing ? HStack({ spacing: 4 }, [searchField(placeholder, setQuery), searchTrailing(shelfSwitch)]) : searchField(placeholder, setQuery);
  const sessionsList = () => VStack({ spacing: 4 }, [
    searchRow(searchPlaceholder),
    VStack({ spacing: 4 }, [
      ...added.map(({ view }) => view()),
      ForEach({ items: entries, key: (entry) => entry.key }, row)
    ]),
    Text(() => {
      if (entries().length > 0) {
        return "";
      }
      if (query().trim()) {
        return cardsShown() ? "" : "No matches.";
      }
      return "No agents running in cmux.";
    }).font(11).color("tertiary").paddingHorizontal(10).paddingTop(10)
  ]);
  const sessions = () => VStack({ spacing: 4 }, [
    ForEach({ items: () => [shelves.find((item) => item.id === shelf())?.id ?? SESSIONS], key: (id) => id }, (id) => {
      const open = shelves.find((item) => item.id === id());
      return open ? VStack({ spacing: 4 }, [searchRow(open.placeholder), open.view(query)]) : sessionsList();
    })
  ]);
  return VStack({ spacing: 8 }, [
    HStack({ spacing: 8 }, [
      header ?? HStack({ spacing: 6 }, [
        Image("square.grid.2x2").font(12).color("accent"),
        Text("Manager").font(13).weight("semibold")
      ]).fixedSize(),
      Spacer({ minLength: 0 }),
      HStack({ spacing: 7 }, [
        ...added.map(({ look, count }) => tally(look, count)),
        ...ORDER.filter((section) => section !== "ended").map((section) => tally(section, () => sections()[section].length))
      ]).fixedSize(),
      ...trailing ? [trailing] : []
    ]),
    ...pages.length ? [
      HStack({ spacing: 4 }, [
        ...[{ id: SESSIONS, label: "Sessions" }, ...pages].map((tab) => chip(tab.label, () => page() === tab.id, () => showPage(tab.id))),
        Spacer({ minLength: 0 })
      ])
    ] : [],
    ForEach({ items: () => [page()], key: (id) => id }, (id) => (pages.find((item) => item.id === id())?.view ?? sessions)()),
    Spacer()
  ]).paddingHorizontal(6);
};

// src/main.ts
sidebar(() => manager());
