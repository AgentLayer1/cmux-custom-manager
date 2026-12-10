/*
 * Example host sidebar · the manager with pages of the host's own.
 *
 *   Sessions   the manager's own list, with buttons of the host's at the end of its search row: Saved swaps the list
 *              for a shelf of the host's, Docs opens a page
 *   Notes      a page of the host's, tabbed beside Sessions under the manager's header and tallies
 */

import { searchField } from "cmux-custom-manager/components";
import { manager, type ShelfSwitch } from "cmux-custom-manager/manager";

const NOTES = ["Ship the beta on Friday", "Rotate the staging keys"];

const notesPage = () => {
  const [query, setQuery] = signal("");
  const shown = computed(() => NOTES.filter((note) => note.toLowerCase().includes(query().trim().toLowerCase())));
  return VStack({ spacing: 8 }, [
    searchField("Search notes…", setQuery),
    VStack({ spacing: 4 }, [
      ForEach({ items: shown, key: (note) => note }, (note) =>
        Text(note).font(11).color("secondary").paddingHorizontal(10),
      ),
    ]),
  ]);
};

const SAVED = ["Retry the flaky upload test", "Pin the CI image"];

// A shelf gets what's typed in the search row it sits under.
const savedShelf = (query: () => string) =>
  VStack({ spacing: 4 }, [
    ForEach(
      { items: () => SAVED.filter((item) => item.toLowerCase().includes(query().trim().toLowerCase())), key: (item) => item },
      (item) => Text(item).font(11).color("secondary").paddingHorizontal(10),
    ),
  ]);

const savedButton = (shelf: ShelfSwitch) =>
  Image("bookmark")
    .font(11)
    .color(() => (shelf.shown() === "saved" ? "accent" : "secondary"))
    .padding(5)
    .cursor("pointer")
    .help("Saved")
    .onTap(() => shelf.toggle("saved"));

const docsButton = () =>
  Image("book")
    .font(11)
    .color("secondary")
    .padding(5)
    .cursor("pointer")
    .help("Docs")
    .onTap(() => cmux("browser.tab.new", { url: "https://example.com/docs" }));

sidebar(() =>
  manager({
    pages: [{ id: "notes", label: "Notes", view: notesPage }],
    searchTrailing: (shelf) => HStack({ spacing: 2 }, [savedButton(shelf), docsButton()]),
    shelves: [{ id: "saved", placeholder: "Search saved…", view: savedShelf }],
  }),
);
