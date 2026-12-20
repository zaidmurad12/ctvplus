import {
  Balloon,
  Castle,
  Clapperboard,
  Compass,
  Drama,
  FaceGrinning,
  FingerprintPattern,
  Flame,
  Heart,
  Hourglass,
  Landmark,
  Mountain,
  Music,
  Rabbit,
  Rocket,
  Skull,
  Swords,
  Users,
  VenetianMask,
  Video,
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
  Icon: typeof Flame;
  deep: string;
  mid: string;
  glow: string;
}

// v293: ordered by how much they are watched (the big three first, the niche ones last), and each
// icon picked to read at a glance (a flame for action, a fingerprint for crime, a mask for mystery).
const GENRES: Genre[] = [
  { key: "action", ar: "أكشن", en: "Action", movie: "Action", tv: "Action & Adventure", Icon: Flame, deep: "#8f1420", mid: "#f0442c", glow: "#ff8a5c" },
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama", Icon: Drama, deep: "#14286e", mid: "#2f6bf0", glow: "#7ab8ff" },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy", Icon: FaceGrinning, deep: "#a34a06", mid: "#f59e0b", glow: "#ffd65a" },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime", Icon: FingerprintPattern, deep: "#18263d", mid: "#3f5f86", glow: "#8fb3d9" },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null, Icon: Hourglass, deep: "#6b0f24", mid: "#e11d48", glow: "#ff8fa0" },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null, Icon: Skull, deep: "#1a0606", mid: "#8b1414", glow: "#ff6b6b" },
  { key: "romance", ar: "رومانسي", en: "Romance", movie: "Romance", tv: null, Icon: Heart, deep: "#7a1240", mid: "#e2468f", glow: "#ffadd4" },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: null, Icon: Compass, deep: "#0b4a2a", mid: "#22a55a", glow: "#9ef0a8" },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy", Icon: Rocket, deep: "#064e4b", mid: "#0ea5a4", glow: "#6ef0e0" },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: null, Icon: Castle, deep: "#3b1366", mid: "#8b3fd9", glow: "#d8a8ff" },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery", Icon: VenetianMask, deep: "#23205e", mid: "#5b5bd6", glow: "#a5a8ff" },
  { key: "animation", ar: "رسوم متحركة", en: "Animation", movie: "Animation", tv: "Animation", Icon: Rabbit, deep: "#4c1d95", mid: "#c049e0", glow: "#ffb3ef" },
  { key: "family", ar: "عائلي", en: "Family", movie: "Family", tv: "Family", Icon: Users, deep: "#0b4f63", mid: "#14a3a0", glow: "#8ff0dc" },
  { key: "kids", ar: "أطفال", en: "Kids", movie: null, tv: "Kids", Icon: Balloon, deep: "#0b5aa6", mid: "#38bdf8", glow: "#ffe58a" },
  { key: "history", ar: "تاريخي", en: "History", movie: "History", tv: null, Icon: Landmark, deep: "#5a3410", mid: "#b7791f", glow: "#f5cf86" },
  { key: "war", ar: "حرب", en: "War", movie: "War", tv: "War & Politics", Icon: Swords, deep: "#2b3b12", mid: "#6b8f2a", glow: "#c8e29a" },
  { key: "documentary", ar: "وثائقي", en: "Documentary", movie: "Documentary", tv: "Documentary", Icon: Video, deep: "#4a3520", mid: "#c08a3e", glow: "#f3d9a4" },
  { key: "music", ar: "موسيقى", en: "Music", movie: "Music", tv: null, Icon: Music, deep: "#5b0f6b", mid: "#c026d3", glow: "#f7a8ff" },
  { key: "western", ar: "الغرب الأمريكي", en: "Western", movie: "Western", tv: "Western", Icon: Mountain, deep: "#5c2c0d", mid: "#d0762a", glow: "#ffc78f" },
];

// v280: "All" - every title of the kind, whatever its genre (asks the server for no genre).
export const ALL_GENRE: Genre = {
  key: "all",
  ar: "الكل",
  en: "All",
  movie: null,
  tv: null,
  Icon: Clapperboard,
  deep: "#312e81",
  mid: "#8b5cf6",
  glow: "#ff9bd2",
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
