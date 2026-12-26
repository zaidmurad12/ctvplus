import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import LinearGradient from "react-native-linear-gradient";
import { View, Text, StyleSheet, ActivityIndicator, findNodeHandle, NativeModules } from "react-native";
import { fetchMoviesPage, type Movie } from "../api";
import PosterGrid, { GridPlaceholder, type PosterGridHandle } from "../components/PosterGrid";
import { SearchX } from "lucide-react-native";
import { FilterBar } from "../components/FilterBar";
import PageTitle from "../components/PageTitle";
import { colors, font, SIDEBAR_LOGO, PAGE_TITLE_LEFT } from "../theme";
import { GRID_START } from "../gridLayout";
import { registerSectionsEntry, useSidebarSectionsHandle } from "../focusRefs";
import { s, fs } from "../scale";
import { Lang, languageName } from "../i18n";
import { pushBackHandler } from "../backStack";
import { OnlyAvailableContext, useAvailableOnly } from "../availability";
import { FILTER_LANGUAGES, SORT_TO_BACKEND, genreQuery, type Genre, type SectionKind, type SortKey } from "../genres";

// v278: one genre's titles (films or series), newest first by default (v280: an order picker too). v280: the page's name and the genre stay
// pinned on the logo's line; the title in focus is shown large under them, and the posters move below it.
// v304: the language and order pickers stand just above the posters, one UP from the first row (PosterGrid). Pages of
// PAGE_SIZE are fetched as the viewer nears the end.

const PAGE_SIZE = 48;
const FIRST_PAGE_RETRY_MS = 6000;

interface Props {
  genre: Genre;
  kind: SectionKind;
  lang: Lang;
  onSelectMovie: (movie: Movie) => void;
  onBack: () => void;
}

function GenreScreen({ genre, kind, lang, onSelectMovie, onBack }: Props) {
  const ar = lang === "ar";
  const availableOnly = useContext(OnlyAvailableContext);
  const [language, setLanguage] = useState("all");
  const [sort, setSort] = useState<SortKey>("newest");
  const [items, setItems] = useState<Movie[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadMoreRef = useRef<() => void>(() => {});
  const sidebarHandle = useSidebarSectionsHandle();
  const page = useRef({ next: 1, hasMore: true, busy: false, token: 0 });
  const gridRef = useRef<PosterGridHandle>(null);
  const firstCard = useRef<View | null>(null);

  useEffect(() => {
    return pushBackHandler(() => {
      onBack();
      return true;
    }, "GenreScreen");
  }, [onBack]);

  const loadMore = useCallback(() => {
    const p = page.current;
    if (p.busy || !p.hasMore) return;
    p.busy = true;
    const token = p.token;
    setLoading(true);
    fetchMoviesPage(kind, p.next, PAGE_SIZE, SORT_TO_BACKEND[sort], language === "all" ? undefined : language, genreQuery(genre, kind), availableOnly)
      .then((res) => {
        if (token !== page.current.token) return;
        setFailed(false);
        p.next += 1;
        p.hasMore = res.hasMore;
        setTotal(res.total ?? null);
        setItems((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...res.items.filter((m) => !seen.has(m.id) && !m.comingSoon)];
        });
      })
      .catch((err) => {
        console.error("[GenreScreen] load failed:", err);
        // Later pages are asked for again as focus moves; an empty page has no card to focus, so it
        // tries again by itself instead of staying blank.
        if (token !== page.current.token || p.next !== 1) return;
        setFailed(true);
        retryTimer.current = setTimeout(() => loadMoreRef.current(), FIRST_PAGE_RETRY_MS);
      })
      .finally(() => {
        if (token !== page.current.token) return;
        p.busy = false;
        setLoading(false);
      });
  }, [kind, language, sort, genre, availableOnly]);

  // A new language (or kind / genre) starts over from page 1.
  useEffect(() => {
    page.current = { next: 1, hasMore: true, busy: false, token: page.current.token + 1 };
    setItems([]);
    setTotal(null);
    gridRef.current?.reset();
    setFailed(false);
    loadMoreRef.current = loadMore;
    loadMore();
    return () => {
      // Whatever is still on its way belongs to the old list (or a closed page).
      page.current.token += 1;
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [loadMore]);

  const onFirstCard = useCallback((node: View | null) => {
    firstCard.current = node;
    // RIGHT from the sidebar lands on the first title.
    registerSectionsEntry(node);
  }, []);
  const shownItems = useAvailableOnly(items);

  const [filterHandle, setFilterHandle] = useState<number | undefined>(undefined);
  const setFilterRef = useCallback((node: View | null) => {
    if (node) setFilterHandle(findNodeHandle(node) ?? undefined);
  }, []);
  const steppers = useMemo(
    () => [
      {
        key: "language",
        label: ar ? "اللغة" : "Language",
        options: [{ key: "all", label: ar ? "الكل" : "All" }, ...FILTER_LANGUAGES.map((c) => ({ key: c, label: languageName(c, lang) }))],
        selectedKey: language,
        onChange: (k: string) => setLanguage(k),
      },
      {
        key: "sort",
        label: ar ? "الترتيب" : "Order",
        options: [
          { key: "newest", label: ar ? "الأحدث" : "Newest" },
          { key: "views", label: ar ? "الأكثر مشاهدة" : "Most watched" },
          { key: "rating", label: ar ? "الأعلى تقييمًا" : "Top rated" },
        ],
        selectedKey: sort,
        onChange: (k: string) => setSort(k as SortKey),
      },
    ],
    [ar, lang, language, sort]
  );
  const escapeDown = useCallback(() => {
    if (gridRef.current?.focusRows()) return;
    [40, 160, 360].forEach((ms) => setTimeout(() => (firstCard.current as any)?.focus?.(), ms));
  }, []);

  const kindLabel = kind === "movie" ? (ar ? "أفلام" : "Films") : ar ? "مسلسلات" : "Series";
  const { Icon } = genre;

  return (
    <View style={styles.root}>
      <PosterGrid
        ref={gridRef}
        items={shownItems}
        lang={lang}
        onSelect={onSelectMovie}
        leftHandle={sidebarHandle ?? undefined}
        upHandle={filterHandle}
        onFirstCard={onFirstCard}
        onNearEnd={loadMore}
        controls={
          <FilterBar
            ref={setFilterRef}
            steppers={steppers}
            onEscapeDown={escapeDown}
            onEscapeLeft={() => sidebarHandle != null && NativeModules.KeyEventBridge?.focusView?.(sidebarHandle)}
          />
        }
        empty={
          loading ? (
            <GridPlaceholder />
          ) : (
            <View style={styles.emptyBox}>
              <View style={styles.emptyIcon}>
                <SearchX size={s(28)} color="#fff" strokeWidth={1.9} />
              </View>
              <Text style={styles.empty}>{failed ? (ar ? "تعذّر الاتصال بالخادم، نعيد المحاولة..." : "Can't reach the server, trying again...") : ar ? "لا يوجد شيء بهذه اللغة في هذا التصنيف" : "No titles in this language yet"}</Text>
            </View>
          )
        }
      />
      <View style={styles.header}>
        <PageTitle title={ar ? "الأقسام" : "Sections"} offsetLeft={GRID_START}>
          <View style={styles.genreTag}>
            {/* v305: the same colours as the genre's tile. */}
            <LinearGradient
              colors={[genre.glow, genre.mid, genre.deep]}
              locations={[0, 0.5, 1]}
              start={{ x: ar ? 1 : 0, y: 0 }}
              end={{ x: ar ? 0 : 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <Icon size={s(16)} color="#fff" strokeWidth={2.3} />
            <Text style={styles.genreTagText}>{ar ? genre.ar : genre.en}</Text>
          </View>
          <Text style={styles.kind}>{kindLabel}</Text>
          {total != null && <View style={styles.dot} />}
          {total != null && <Text style={styles.count}>{ar ? `${thousands(total)} ${kind === "movie" ? "فيلم" : "مسلسل"}` : `${thousands(total)} titles`}</Text>}
          {loading && items.length > 0 && <ActivityIndicator color="#fff" size="small" />}
        </PageTitle>
      </View>
    </View>
  );
}

const HEADER_H = s(64);

// 1240 -> 1,240
function thousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+$)/g, ",");
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: GRID_START },
  // Pinned on the logo's line: the page name and the genre.
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: HEADER_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - HEADER_H / 2,
    marginLeft: Math.max(0, PAGE_TITLE_LEFT - GRID_START),
    marginRight: s(32),
  },
  genreTag: { flexDirection: "row", alignItems: "center", gap: s(6), height: s(34), paddingHorizontal: s(14), borderRadius: s(17), overflow: "hidden", backgroundColor: "#111" },
  genreTagText: { color: "#fff", fontSize: fs(15), fontFamily: font.bold, includeFontPadding: false },
  kind: { color: colors.textSecondary, fontSize: fs(15), fontFamily: font.semiBold },
  dot: { width: s(4), height: s(4), borderRadius: s(2), backgroundColor: colors.textMuted },
  count: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.bold },
  emptyBox: { alignItems: "center", gap: s(16), marginTop: s(10) },
  emptyIcon: { width: s(72), height: s(72), borderRadius: s(36), backgroundColor: colors.surfaceActive, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.textSecondary, fontSize: fs(16), fontFamily: font.semiBold },
});

// v288: App re-renders on every app-level change (a sidebar list move, a page switch) - memo keeps
// this screen (often mounted but hidden) out of it unless its own props changed.
export default React.memo(GenreScreen);
