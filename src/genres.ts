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
  // v296: a second colour washing in from the bottom corner, so two colours blend on the tile.
  accent: string;
}

// v293: ordered by how much they are watched (the big three first, the niche ones last), and each
// icon picked to read at a glance (a flame for action, a fingerprint for crime, a mask for mystery).
// v296: bright colours - three bright stops corner to corner, plus an accent colour blending in from the
// opposite corner (the owner found v295's deep tones dull).
const GENRES: Genre[] = [
  { key: "action", ar: "أكشن", en: "Action", movie: "Action", tv: "Action & Adventure", Icon: Flame, deep: "#e0115f", mid: "#ff6b2c", glow: "#ffd23f", accent: "#ff2d55" },
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama", Icon: Drama, deep: "#6a3cff", mid: "#3d7bff", glow: "#5ee7ff", accent: "#00c2ff" },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy", Icon: FaceGrinning, deep: "#ff6a3d", mid: "#ffb020", glow: "#fff36b", accent: "#ffd000" },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime", Icon: FingerprintPattern, deep: "#1f2f7a", mid: "#3a6bd8", glow: "#7ad7ff", accent: "#00e0c6" },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null, Icon: Hourglass, deep: "#a3195b", mid: "#ff3e6c", glow: "#ff9a8b", accent: "#ff7a00" },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null, Icon: Skull, deep: "#4a0072", mid: "#c3002f", glow: "#ff5f6d", accent: "#8e00ff" },
  { key: "romance", ar: "رومانسي", en: "Romance", movie: "Romance", tv: null, Icon: Heart, deep: "#b5179e", mid: "#ff4f9a", glow: "#ffb3d9", accent: "#ff7eb3" },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: null, Icon: Compass, deep: "#0f8b8d", mid: "#2ecc71", glow: "#c6ff5c", accent: "#ffd23f" },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy", Icon: Rocket, deep: "#3a47ff", mid: "#00c9d6", glow: "#7cffcb", accent: "#00ffa3" },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: null, Icon: Castle, deep: "#5b21ff", mid: "#a855f7", glow: "#f5a8ff", accent: "#ff5ccf" },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery", Icon: VenetianMask, deep: "#3b0aa8", mid: "#6366f1", glow: "#b8b5ff", accent: "#22d3ee" },
  { key: "animation", ar: "رسوم متحركة", en: "Animation", movie: "Animation", tv: "Animation", Icon: Rabbit, deep: "#8b5cf6", mid: "#ff7ad9", glow: "#ffe36b", accent: "#4dd8ff" },
  { key: "family", ar: "عائلي", en: "Family", movie: "Family", tv: "Family", Icon: Users, deep: "#1971c2", mid: "#20c997", glow: "#a8ffcf", accent: "#ffd43b" },
  { key: "kids", ar: "أطفال", en: "Kids", movie: null, tv: "Kids", Icon: Balloon, deep: "#7c4dff", mid: "#4fc3f7", glow: "#fff176", accent: "#ff8a65" },
  { key: "history", ar: "تاريخي", en: "History", movie: "History", tv: null, Icon: Landmark, deep: "#b4541a", mid: "#f0a030", glow: "#ffe0a3", accent: "#ff6f61" },
  { key: "war", ar: "حرب", en: "War", movie: "War", tv: "War & Politics", Icon: Swords, deep: "#2e7d32", mid: "#7cb342", glow: "#e2f07a", accent: "#ffb300" },
  { key: "documentary", ar: "وثائقي", en: "Documentary", movie: "Documentary", tv: "Documentary", Icon: Video, deep: "#d9534f", mid: "#f2b84b", glow: "#fff1c1", accent: "#4db6ac" },
  { key: "music", ar: "موسيقى", en: "Music", movie: "Music", tv: null, Icon: Music, deep: "#7c4dff", mid: "#e040fb", glow: "#ffb3ff", accent: "#ff4081" },
  { key: "western", ar: "الغرب الأمريكي", en: "Western", movie: "Western", tv: "Western", Icon: Mountain, deep: "#c2410c", mid: "#ff8a3d", glow: "#ffd59e", accent: "#ffcc00" },
];

// v280: "All" - every title of the kind, whatever its genre (asks the server for no genre).
export const ALL_GENRE: Genre = {
  key: "all",
  ar: "الكل",
  en: "All",
  movie: null,
  tv: null,
  Icon: Clapperboard,
  deep: "#4f46e5",
  mid: "#b06bff",
  glow: "#ffd1f5",
  accent: "#ff6ec7",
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
