import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { fixture } from "../preview/fixture.ts";
import { bundle } from "../scripts/build.ts";

// cmux's runtime is GPL-licensed, so it is loaded from the installed app rather than vendored.
const RUNTIME =
  process.env.CMUX_SIDEBAR_RUNTIME ??
  "/Applications/cmux.app/Contents/Resources/CmuxSwiftRenderUI_CmuxSwiftRenderUI.bundle/Contents/Resources/SidebarRuntime.js";
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MANAGER = readFileSync(join(ROOT, "dist", "manager.js"), "utf8");
const HOST = await bundle("examples/host.ts");
const TABS = await bundle("examples/tabs.ts");
const PINNED = await bundle("examples/pinned.ts");
const FILTERS = await bundle("examples/filters.ts");

type Op =
  | { op: "create"; id: string; type: string }
  | { op: "update"; id: string; key: string; value: unknown }
  | { op: "children"; id: string; children: string[] }
  | { op: "append"; id: string; child: string }
  | { op: "remove"; id: string }
  | { op: "root"; id: string };

interface SceneNode {
  type: string;
  props: Record<string, unknown>;
  children: string[];
}

interface Action {
  kind: string;
  method?: string;
  params?: Record<string, string>;
}

const mount = (data: typeof fixture, script = MANAGER) => {
  const nodes = new Map<string, SceneNode>();
  const actions: Action[] = [];
  let root = "";
  const apply = (op: Op) => {
    const node = nodes.get(op.id);
    switch (op.op) {
      case "create":
        nodes.set(op.id, { type: op.type, props: {}, children: [] });
        break;
      case "update":
        if (node) {
          node.props[op.key] = op.value;
        }
        break;
      case "children":
        if (node) {
          node.children = op.children;
        }
        break;
      case "append":
        node?.children.push(op.child);
        break;
      case "remove":
        nodes.delete(op.id);
        break;
      case "root":
        root = op.id;
        break;
    }
  };
  const context = createContext({
    __host_applyOps: (json: string) => (JSON.parse(json) as Op[]).forEach(apply),
    __host_action: (json: string) => actions.push(JSON.parse(json) as Action),
    __host_log: () => {},
    __host_clipboardWrite: () => false,
  });
  runInContext(readFileSync(RUNTIME, "utf8"), context);
  const setData = (key: string, value: unknown) => context.__setData(key, JSON.stringify(value));
  Object.entries(data).forEach(([key, value]) => setData(key, value));
  runInContext(script, context);

  const walk = (id: string): string[] => [id, ...(nodes.get(id)?.children ?? []).flatMap(walk)];
  const visibleTexts = () =>
    walk(root)
      .map((id) => nodes.get(id))
      .filter((node) => node?.type === "text")
      .map((node) => String(node?.props.text ?? ""))
      .filter(Boolean);
  const tappableHolding = (text: string) =>
    walk(root)
      .filter((id) => nodes.get(id)?.props.tappable)
      .findLast((id) => walk(id).some((inner) => nodes.get(inner)?.props.text === text));
  const tap = (text: string) => {
    const id = tappableHolding(text);
    if (!id) {
      throw new Error(`nothing tappable shows "${text}"`);
    }
    context.__dispatch(id, "tap", "");
    return actions.at(-1);
  };
  // The first tappable showing it, where a later card wears the same text as a badge (a filter's chip, say).
  const tapFirst = (text: string) => {
    const id = walk(root)
      .filter((node) => nodes.get(node)?.props.tappable)
      .find((node) => walk(node).some((inner) => nodes.get(inner)?.props.text === text));
    if (!id) {
      throw new Error(`nothing tappable shows "${text}"`);
    }
    context.__dispatch(id, "tap", "");
  };
  const type = (text: string) => {
    const field = walk(root).find((id) => nodes.get(id)?.type === "textfield");
    context.__dispatch(field, "edit", JSON.stringify({ text }));
  };
  const tapIcon = (symbol: string) => {
    const id = walk(root)
      .filter((node) => nodes.get(node)?.props.tappable)
      .findLast((node) => walk(node).some((inner) => nodes.get(inner)?.props.systemName === symbol));
    if (!id) {
      throw new Error(`nothing tappable shows the ${symbol} icon`);
    }
    context.__dispatch(id, "tap", "");
  };
  const images = () =>
    walk(root)
      .map((id) => nodes.get(id))
      .filter((node) => node?.type === "image")
      .map((node) => String(node?.props.systemName ?? ""))
      .filter(Boolean);
  return { visibleTexts, tap, tapFirst, tapIcon, type, images, setData };
};

// The example host's two sections as they first draw: the queue with its first card expanded, then the folded note.
const HOSTED = [
  "QUEUE",
  "2",
  "Draft the release notes",
  "~10m",
  "Docs",
  "Start",
  "Find the flaky checkout test",
  "~20m",
  "Checkout",
  "It failed twice on main this week",
  "NOTES",
  "1",
];
const withoutHosted = (texts: string[]) => {
  const at = texts.indexOf("QUEUE");
  return at < 0 ? texts : [...texts.slice(0, at), ...texts.slice(at + HOSTED.length)];
};
const HEADERS = ["NEEDS YOU", "RUNNING", "RECENT", "IDLE", "ENDED"];
const titles = fixture.workspaces.flatMap((workspace) => workspace.tabs.map((tab) => tab.title));
const subagents = fixture.workspaces.flatMap((workspace) =>
  (workspace.agents ?? []).flatMap((agent) => (agent.children ?? []).map((child) => child.label ?? "")),
);
const outline = (texts: string[]) =>
  texts.filter((text) => HEADERS.includes(text) || titles.includes(text) || subagents.includes(text));
const FULL_OUTLINE = [
  "NEEDS YOU",
  "Partial refunds design",
  "Dark mode audit",
  "RUNNING",
  "Push notification retries",
  "rate-limit-middleware",
  "Review the limiter for race conditions",
  "Write load-test scenarios",
  "Check Redis key expiry",
  "RECENT",
  "Search indexing",
  "IDLE",
  "Frost date lookup",
  "ENDED",
];
// The example host leaves out the only Idle session, so its manager draws the rest.
const EXCLUDED = "Frost date lookup";
const HOST_OUTLINE = FULL_OUTLINE.filter((text) => text !== "IDLE" && text !== EXCLUDED);
const withoutExcluded = structuredClone(fixture);
withoutExcluded.workspaces.forEach((workspace) => {
  const panels = new Set(workspace.tabs.filter((tab) => tab.title === EXCLUDED).map((tab) => tab.id));
  workspace.agents = workspace.agents?.filter((agent) => !panels.has(agent.panelId ?? ""));
});

test("dist/manager.js is built from the current source", async () => {
  expect(await bundle("src/main.ts"), "dist is stale: run `bun run build`").toBe(MANAGER);
});

test("sorts sessions by what needs you, with subagents under their session and Ended collapsed", () => {
  const { visibleTexts } = mount(fixture);
  expect(outline(visibleTexts())).toEqual(FULL_OUTLINE);
});

test("tapping a session focuses its own tab, not just its workspace", () => {
  const { tap } = mount(fixture);
  expect(tap("Dark mode audit")).toEqual({
    kind: "cmux",
    method: "surface.focus",
    params: { surface_id: "w-mobile-s-darkmode-surface", workspace_id: "w-mobile" },
  });
  expect(tap("Check Redis key expiry")?.params?.surface_id).toBe("w-checkout-s-ratelimit-surface");
});

test("a tab with no focus target yet selects its workspace", () => {
  const pending = structuredClone(fixture);
  pending.workspaces.forEach((workspace) => workspace.tabs.forEach((tab) => delete tab.surfaceId));
  expect(mount(pending).tap("Search indexing")).toEqual({
    kind: "cmux",
    method: "workspace.select",
    params: { workspace_id: "w-docs" },
  });
});

test("search narrows the list to matching sessions", () => {
  const { visibleTexts, type } = mount(fixture);
  type("garden");
  expect(outline(visibleTexts())).toEqual(["IDLE", "Frost date lookup", "ENDED"]);
});

test("a host sidebar draws its own Needs-you strip from the model, with cards that focus their tab", () => {
  const { visibleTexts, tap } = mount(fixture, HOST);
  expect(outline(visibleTexts())).toEqual(["Partial refunds design", "Dark mode audit"]);
  expect(tap("Dark mode audit")?.method).toBe("surface.focus");
});

test("a host sidebar mounts the whole manager as a page, and again after leaving it", () => {
  const { visibleTexts, tap, type } = mount(fixture, HOST);
  tap("Agents");
  expect(outline(visibleTexts())).toEqual(HOST_OUTLINE);
  type("garden");
  expect(outline(visibleTexts())).toEqual(["ENDED"]);
  tap("Today");
  expect(outline(visibleTexts())).toEqual(["Partial refunds design", "Dark mode audit"]);
  tap("Agents");
  expect(outline(visibleTexts()), "a remounted manager starts with an empty search").toEqual(HOST_OUTLINE);
});

test("the manager draws its own title, and a host's header in its place", () => {
  const own = mount(withoutExcluded).visibleTexts();
  expect(own[0]).toBe("Manager");
  const host = mount(fixture, HOST);
  host.tap("Agents");
  const texts = host.visibleTexts();
  expect(texts.slice(0, 4), "the host's tabs lead the header row, then its sections' tallies").toEqual(["Today", "Agents", "2", "1"]);
  expect(texts).not.toContain("Manager");
  expect(
    withoutHosted(texts.slice(4)).filter((text) => text !== "Reload"),
    "everything after the host's header, button and sections is the manager's own, for the sessions the host keeps",
  ).toEqual(own.slice(1));
});

test("a host's trailing view ends the header row, after the tallies", () => {
  const host = mount(fixture, HOST);
  host.tap("Agents");
  expect(host.visibleTexts().indexOf("Reload"), "the reload button follows the host's two tallies and the manager's four").toBe(8);
  expect(host.tap("Reload")).toMatchObject({ method: "sidebar.custom.reload", params: { name: "host" } });
});

test("every section header leads with its icon", () => {
  const { images } = mount(fixture);
  expect(images()).toEqual(expect.arrayContaining(["hand.raised.fill", "play.fill", "clock.fill", "moon.zzz.fill", "stop.fill"]));
});

test("a host's sections sit above Needs you in order, with their own icons, counts and fold state", () => {
  const host = mount(fixture, HOST);
  host.tap("Agents");
  const texts = host.visibleTexts();
  const at = texts.indexOf("QUEUE");
  expect(texts.slice(at, at + HOSTED.length), "the queue open with its first card expanded, the note folded").toEqual(HOSTED);
  expect(texts[at + HOSTED.length], "the manager's first section follows").toBe("NEEDS YOU");
  expect(host.images()).toEqual(expect.arrayContaining(["tray.full.fill", "note.text"]));
  host.tap("NOTES");
  expect(host.visibleTexts(), "a content section shows its own view once opened").toContain("Ship the beta on Friday");
});

test("a pinned section stays open: no chevron, a folded start ignored, and a tapped header does nothing", () => {
  const host = mount(fixture, PINNED);
  expect(host.visibleTexts()).toEqual(expect.arrayContaining(["HOME", "Always here"]));
  expect(() => host.tap("HOME"), "its header takes no tap").toThrow("nothing tappable");
  expect(host.images().filter((symbol) => symbol.startsWith("chevron.")), "every section but the pinned one has one").toHaveLength(
    host.visibleTexts().filter((text) => ["INBOX", "NEEDS YOU", "RUNNING", "RECENT", "IDLE", "ENDED"].includes(text)).length,
  );
});

test("a card section's lead shows under its header while its cards are folded, and isn't counted", () => {
  const host = mount(fixture, PINNED);
  const texts = host.visibleTexts();
  const at = texts.indexOf("INBOX");
  expect(texts.slice(at, at + 3)).toEqual(["INBOX", "1", "Pinned on top"]);
  expect(texts).not.toContain("A folded card");
  host.tap("INBOX");
  expect(host.visibleTexts()).toEqual(expect.arrayContaining(["Pinned on top", "A folded card"]));
});

test("a filtering section's chips show only while it's open: one per kind, most cards first, with counts", () => {
  const host = mount(fixture, FILTERS);
  expect(host.visibleTexts(), "folded, no chips").not.toContain("reviews");
  host.tap("INBOX");
  const texts = host.visibleTexts();
  const at = texts.indexOf("reviews");
  expect(texts.slice(at, at + 6)).toEqual(["reviews", "2", "ci", "1", "Note", "1"]);
  expect(texts.slice(texts.indexOf("INBOX"), texts.indexOf("INBOX") + 2), "the header counts every card").toEqual(["INBOX", "4"]);
});

test("picking chips narrows the cards to their kinds, a second tap unpicks, and Clear shows all again", () => {
  const host = mount(fixture, FILTERS);
  host.tap("INBOX");
  host.tapFirst("reviews");
  expect(host.visibleTexts()).toEqual(expect.arrayContaining(["Review the export button", "Review the rate limiter"]));
  expect(host.visibleTexts()).not.toContain("CI failing on the footer");
  host.tapFirst("ci");
  expect(host.visibleTexts(), "a second kind adds its cards").toContain("CI failing on the footer");
  expect(host.visibleTexts()).not.toContain("A flaky test pattern");
  host.tapFirst("reviews");
  expect(host.visibleTexts()).not.toContain("Review the export button");
  expect(host.visibleTexts()).toContain("CI failing on the footer");
  host.tap("Clear");
  expect(host.visibleTexts()).toEqual(expect.arrayContaining(["Review the export button", "CI failing on the footer", "A flaky test pattern"]));
  expect(host.visibleTexts(), "nothing picked, no Clear").not.toContain("Clear");
});

test("the chips count what the search leaves, and a section of one kind shows none", () => {
  const host = mount(fixture, FILTERS);
  host.tap("INBOX");
  host.type("export");
  expect(host.visibleTexts(), "one kind left, nothing to filter").not.toContain("Note");
  host.type("footer flaky");
  expect(host.visibleTexts(), "no card matches both words").not.toContain("ci");
  host.type("");
  const texts = host.visibleTexts();
  const quiet = texts.slice(texts.indexOf("QUIET"));
  expect(quiet.filter((text) => text === "ideas"), "QUIET's two cards wear their badge, and no chip doubles it").toHaveLength(2);
});

test("a section with nothing in it shows no chevron and ignores a tap", () => {
  const host = mount(fixture, PINNED);
  const texts = host.visibleTexts();
  expect(texts.slice(texts.indexOf("EMPTY"), texts.indexOf("EMPTY") + 3)).toEqual(["EMPTY", "0", "Nothing below"]);
  const chevrons = host.images().filter((symbol) => symbol.startsWith("chevron.")).length;
  host.tap("EMPTY");
  expect(host.images().filter((symbol) => symbol.startsWith("chevron.")), "still none of its own after a tap").toHaveLength(chevrons);
  expect(host.visibleTexts()).toContain("Nothing below");
});

test("a section's fold follows its getter as data arrives, until its header is tapped", () => {
  const host = mount({ ...fixture, workspaces: [] }, HOST);
  host.tap("Agents");
  expect(host.visibleTexts(), "nothing needs you yet, so the note is open").toContain("Ship the beta on Friday");
  host.setData("workspaces", fixture.workspaces);
  expect(host.visibleTexts(), "a session needs you, so it folds").not.toContain("Ship the beta on Friday");
  host.tap("NOTES");
  host.setData("workspaces", []);
  host.setData("workspaces", fixture.workspaces);
  expect(host.visibleTexts(), "a tap outlasts later data").toContain("Ship the beta on Friday");
});

test("when an expanded card leaves, the next one opens", () => {
  const host = mount(fixture, HOST);
  host.tap("Agents");
  host.tap("Start");
  const texts = host.visibleTexts();
  expect(texts).not.toContain("Draft the release notes");
  expect(texts.slice(texts.indexOf("QUEUE"), texts.indexOf("QUEUE") + 6)).toEqual([
    "QUEUE",
    "1",
    "Find the flaky checkout test",
    "~20m",
    "Checkout",
    "Start",
  ]);
});

test("a closed card shows its summary, and opening it trades the summary for the body", () => {
  const host = mount(fixture, HOST);
  host.tap("Agents");
  expect(host.visibleTexts(), "the expanded card shows its body instead").not.toContain("Three PRs merged since the last notes");
  host.tap("Find the flaky checkout test");
  const texts = host.visibleTexts();
  expect(texts).toContain("Three PRs merged since the last notes");
  expect(texts).not.toContain("It failed twice on main this week");
});

test("a card's chevron says whether it is open, and turns as it opens and closes", () => {
  const host = mount(fixture, HOST);
  host.tap("Agents");
  const cardChevrons = () => {
    const sections = host.images().filter((symbol) => symbol.startsWith("chevron."));
    return { down: sections.filter((symbol) => symbol === "chevron.down").length, right: sections.filter((symbol) => symbol === "chevron.right").length };
  };
  host.tap("Find the flaky checkout test");
  const opened = cardChevrons();
  host.tap("Find the flaky checkout test");
  expect(cardChevrons(), "closing the open card turns its chevron from down to right").toEqual({
    down: opened.down - 1,
    right: opened.right + 1
  });
  host.tap("Find the flaky checkout test");
  expect(cardChevrons(), "and opening it turns it back").toEqual(opened);
});

test("a card opens and closes on its own tap, and its header folds the section", () => {
  const host = mount(fixture, HOST);
  host.tap("Agents");
  host.tap("Find the flaky checkout test");
  const texts = host.visibleTexts();
  expect(texts.indexOf("Start"), "only the picked card is expanded").toBeGreaterThan(texts.indexOf("Find the flaky checkout test"));
  host.tap("Find the flaky checkout test");
  expect(host.visibleTexts()).not.toContain("Start");
  host.tap("QUEUE");
  expect(host.visibleTexts()).not.toContain("Draft the release notes");
});

test("the search narrows a section's cards too, and a section with none left hides", () => {
  const host = mount(fixture, HOST);
  host.tap("Agents");
  host.type("flaky");
  expect(host.visibleTexts()).toContain("Find the flaky checkout test");
  expect(host.visibleTexts()).not.toContain("Draft the release notes");
  expect(host.visibleTexts(), "a matching card is a match").not.toContain("No matches.");
  host.type("garden");
  expect(host.visibleTexts()).not.toContain("QUEUE");
  expect(host.visibleTexts(), "a content section keeps its own count").toContain("NOTES");
});

test("a host's exclude leaves a session out of every section, tally and search", () => {
  const own = mount(fixture);
  expect(own.visibleTexts(), "the plain manager still shows it").toContain(EXCLUDED);
  expect(own.visibleTexts()[4], "and tallies it under Idle").toBe("1");
  const host = mount(fixture, HOST);
  host.tap("Agents");
  const texts = host.visibleTexts();
  expect(texts).not.toContain(EXCLUDED);
  expect(texts).not.toContain("IDLE");
  expect(texts[7], "the Idle tally drops by one").toBe("0");
  host.type("frost");
  expect(host.visibleTexts(), "a search that only it matched finds nothing").toContain("No matches.");
});

test("a host's pages are tabbed after Sessions under the header, which keeps its tallies on every page", () => {
  const host = mount(fixture, TABS);
  const sessions = host.visibleTexts();
  expect(sessions.slice(0, 1)).toEqual(["Manager"]);
  const tallies = sessions.slice(1, 5);
  expect(sessions.slice(5, 7)).toEqual(["Sessions", "Notes"]);
  expect(outline(sessions)).toEqual(FULL_OUTLINE);
  host.tap("Notes");
  const notes = host.visibleTexts();
  expect(notes.slice(0, 7)).toEqual(["Manager", ...tallies, "Sessions", "Notes"]);
  expect(notes).toContain("Ship the beta on Friday");
  expect(notes).not.toContain("NEEDS YOU");
  host.type("staging");
  expect(host.visibleTexts()).not.toContain("Ship the beta on Friday");
});

test("coming back to Sessions builds it fresh, with an empty search", () => {
  const host = mount(fixture, TABS);
  host.type("redis");
  expect(outline(host.visibleTexts())).not.toEqual(FULL_OUTLINE);
  host.tap("Notes");
  host.tap("Sessions");
  expect(outline(host.visibleTexts())).toEqual(FULL_OUTLINE);
});

test("a host's search button ends the sessions search row, and only on Sessions", () => {
  const host = mount(fixture, TABS);
  expect(host.images()).toContain("book");
  host.tap("Notes");
  expect(host.images()).not.toContain("book");
  host.tap("Sessions");
  expect(host.images()).toContain("book");
});

test("a host's search-row button swaps the sessions for its shelf, searched from the same row, and back again", () => {
  const host = mount(fixture, TABS);
  const header = host.visibleTexts().slice(0, 7);
  host.tapIcon("bookmark");
  const saved = host.visibleTexts();
  expect(saved).toContain("Retry the flaky upload test");
  expect(saved).not.toContain("NEEDS YOU");
  expect(saved.slice(0, 7), "the header, its tallies and the tabs stay").toEqual(header);
  host.type("ci image");
  expect(host.visibleTexts()).not.toContain("Retry the flaky upload test");
  expect(host.visibleTexts()).toContain("Pin the CI image");
  host.tapIcon("bookmark");
  expect(outline(host.visibleTexts())).toEqual(FULL_OUTLINE);
});

test("the Sessions tab closes a shelf left open", () => {
  const host = mount(fixture, TABS);
  host.tapIcon("bookmark");
  expect(host.visibleTexts()).toContain("Retry the flaky upload test");
  host.tap("Notes");
  host.tap("Sessions");
  expect(outline(host.visibleTexts())).toEqual(FULL_OUTLINE);
});

test("without pages the manager draws no tabs", () => {
  expect(mount(fixture).visibleTexts()).not.toContain("Sessions");
});

test("cmux's workspace groups draw no chips; searching a group's name narrows the list to it", () => {
  const { visibleTexts, type } = mount(fixture);
  expect(visibleTexts()).not.toContain("All");
  expect(visibleTexts()).not.toContain("Side projects");
  type("side projects");
  expect(outline(visibleTexts())).toContain("Frost date lookup");
  expect(outline(visibleTexts())).not.toContain("Dark mode audit");
});
