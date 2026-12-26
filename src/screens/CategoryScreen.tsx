import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator } from "react-native";
import type { Category, Movie } from "../api";
import { COMING_SOON_CATEGORY_ID } from "../api";
import PosterGrid from "../components/PosterGrid";
import { colors, font, SIDEBAR_LOGO, PAGE_TITLE_LEFT } from "../theme";
import PageTitle from "../components/PageTitle";
import { GRID_START } from "../gridLayout";
import { useSidebarHomeHandle, registerCategoryEntry } from "../focusRefs";
import { s, fs } from "../scale";
import { Lang, pickText } from "../i18n";
import { pushBackHandler } from "../backStack";
import { useAvailableOnly } from "../availability";

interface Props {
  category: Category;
  lang: Lang;
  onSelectMovie: (movie: Movie) => void;
  onBack: () => void;
}

// The "View more" screen behind a home row: every title in that list, as a grid under a spotlight
// (PosterGrid), the same as a genre's page.
function CategoryScreen({ category, lang, onSelectMovie, onBack }: Props) {
  // A row that already carries all its items shows them at once; a built-in row starts from the head it
  // already has and swaps in the fuller list once that arrives.
  const [items, setItems] = useState<Movie[]>(category.items);
  const [loading, setLoading] = useState(!!category.loadAll);
  // The sidebar stays visible next to this page now (see App.tsx) - LEFT from the first column
  // goes to it, same as Movies/Series.
  const homeHandle = useSidebarHomeHandle();

  useEffect(() => {
    if (!category.loadAll) return;
    let cancelled = false;
    category
      .loadAll()
      .then((all) => {
        if (!cancelled && all.length > 0) setItems(all);
      })
      .catch((err) => console.error("[CategoryScreen] loadAll failed:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category]);

  useEffect(() => {
    return pushBackHandler(() => {
      onBack();
      return true;
    }, "CategoryScreen");
  }, [onBack]);

  // v275: "coming soon" titles are shown in Home's slider only.
  const readyItems = useMemo(
    () => (category.id === COMING_SOON_CATEGORY_ID ? items : items.filter((m) => !m.comingSoon)),
    [items, category.id]
  );
  const shownItems = useAvailableOnly(readyItems);
  useEffect(() => () => registerCategoryEntry(null), []);

  return (
    <View style={styles.root}>
      {/* RIGHT from the sidebar lands on the first title (see Sidebar's homeCovered). */}
      <PosterGrid items={shownItems} lang={lang} onSelect={onSelectMovie} leftHandle={homeHandle ?? undefined} onFirstCard={registerCategoryEntry} />
      <View style={styles.header}>
        <PageTitle title={pickText(category.titleAr, category.titleEn, lang)} offsetLeft={PAGE_TITLE_LEFT}>
          <Text style={styles.count}>{lang === "ar" ? `${readyItems.length} عنوان` : `${readyItems.length} titles`}</Text>
          {loading && <ActivityIndicator color="#fff" size="small" />}
        </PageTitle>
      </View>
    </View>
  );
}

const HEADER_H = s(64);

// Laid out like Movies/Series: content starts at GRID_START (clear of the sidebar), header centered
// on the sidebar logo, same title size.
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: GRID_START },
  // Pinned on the logo's line, same as a genre's page (GenreScreen).
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: HEADER_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - HEADER_H / 2,
    marginLeft: Math.max(0, PAGE_TITLE_LEFT - GRID_START),
    marginRight: s(32),
  },
  count: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.bold },
});

// v288: App re-renders on every app-level change (a sidebar list move, a page switch) - memo keeps
// this screen (often mounted but hidden) out of it unless its own props changed.
export default React.memo(CategoryScreen);
