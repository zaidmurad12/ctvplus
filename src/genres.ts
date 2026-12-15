import {
  Baby,
  Compass,
  Drama,
  Eye,
  Ghost,
  Heart,
  HeartPulse,
  LayoutGrid,
  Landmark,
  Mountain,
  Music,
  PartyPopper,
  Rocket,
  Search,
  Sparkles,
  Swords,
  Users,
  Video,
  WandSparkles,
  Zap,
} from "lucide-react-native";

// The genres the Sections page offers, each with its own look (a deep tone, a brighter one and a
// glow in the corner). The catalog keeps TMDB's English genre names, and TMDB names some TV genres
// differently - `movie` / `tv` say what to ask the server for; null = that kind has no such genre
// (then it isn't shown for that kind).
export type SectionKind = "movie" | "series";

export interface Genre {
  key: string;
  ar: string;
  en: string;
  movie: string | null;
  tv: string | null;
  Icon: typeof Zap;
  deep: string;
  mid: string;
  glow: string;
}

export const GENRES: Genre[] = [
  { key: "action", ar: "أكشن", en: "Action", movie: "Action", tv: "Action & Adventure", Icon: Zap, deep: "#3b0808", mid: "#b91c1c", glow: "#fb923c" },
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama", Icon: Drama, deep: "#0a1633", mid: "#2563eb", glow: "#93c5fd" },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy", Icon: PartyPopper, deep: "#3a1d04", mid: "#c2410c", glow: "#fde047" },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime", Icon: Search, deep: "#0f172a", mid: "#3b5b8c", glow: "#7dd3fc" },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null, Icon: HeartPulse, deep: "#2b0a0a", mid: "#dc2626", glow: "#fda4af" },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null, Icon: Ghost, deep: "#0a0a0a", mid: "#991b1b", glow: "#f87171" },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery", Icon: Eye, deep: "#1e1b4b", mid: "#4f46e5", glow: "#c7d2fe" },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy", Icon: Rocket, deep: "#042f2e", mid: "#0d9488", glow: "#67e8f9" },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: null, Icon: WandSparkles, deep: "#1f0a2e", mid: "#7e22ce", glow: "#e9d5ff" },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: null, Icon: Compass, deep: "#052e16", mid: "#16a34a", glow: "#bbf7d0" },
  { key: "animation", ar: "رسوم متحركة", en: "Animation", movie: "Animation", tv: "Animation", Icon: Sparkles, deep: "#1e0b4b", mid: "#6d28d9", glow: "#f0abfc" },
  { key: "family", ar: "عائلي", en: "Family", movie: "Family", tv: "Family", Icon: Users, deep: "#062636", mid: "#0e7490", glow: "#5eead4" },
  { key: "kids", ar: "أطفال", en: "Kids", movie: null, tv: "Kids", Icon: Baby, deep: "#082f49", mid: "#0284c7", glow: "#fef08a" },
  { key: "romance", ar: "رومانسي", en: "Romance", movie: "Romance", tv: null, Icon: Heart, deep: "#3b0430", mid: "#be185d", glow: "#f9a8d4" },
  { key: "history", ar: "تاريخي", en: "History", movie: "History", tv: null, Icon: Landmark, deep: "#241104", mid: "#92400e", glow: "#fcd34d" },
  { key: "war", ar: "حرب", en: "War", movie: "War", tv: "War & Politics", Icon: Swords, deep: "#1a2e05", mid: "#65a30d", glow: "#ecfccb" },
  { key: "documentary", ar: "وثائقي", en: "Documentary", movie: "Documentary", tv: "Documentary", Icon: Video, deep: "#1c1917", mid: "#b45309", glow: "#fde68a" },
  { key: "music", ar: "موسيقى", en: "Music", movie: "Music", tv: null, Icon: Music, deep: "#2a0a1f", mid: "#a21caf", glow: "#f5d0fe" },
  { key: "western", ar: "الغرب الأمريكي", en: "Western", movie: "Western", tv: "Western", Icon: Mountain, deep: "#2a1606", mid: "#a16207", glow: "#fed7aa" },
];

// v280: "All" - every title of the kind, whatever its genre (asks the server for no genre).
export const ALL_GENRE: Genre = {
  key: "all",
  ar: "الكل",
  en: "All",
  movie: null,
  tv: null,
  Icon: LayoutGrid,
  deep: "#1e1b4b",
  mid: "#7c3aed",
  glow: "#f472b6",
};

export function genresFor(kind: SectionKind): Genre[] {
  return [ALL_GENRE, ...GENRES.filter((g) => (kind === "movie" ? g.movie : g.tv))];
}

export function genreQuery(genre: Genre, kind: SectionKind): string | undefined {
  if (genre.key === ALL_GENRE.key) return undefined;
  return (kind === "movie" ? genre.movie : genre.tv) ?? undefined;
}

// The genre page's order (the same three the old Movies/Series pages had).
export type SortKey = "newest" | "views" | "rating";
export const SORT_TO_BACKEND: Record<SortKey, "releaseDate" | "popularity" | "rating"> = {
  newest: "releaseDate",
  views: "popularity",
  rating: "rating",
};

// The language filter on a genre's page ("all" first).
export const FILTER_LANGUAGES = ["ar", "en", "tr", "ko", "hi", "ja", "es", "fr", "zh", "ru", "it", "de", "fa"];
