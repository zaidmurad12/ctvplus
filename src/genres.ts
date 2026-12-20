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
// v295: richer colours - a light tint in the top corner running into a deep tone at the bottom.
const GENRES: Genre[] = [
  { key: "action", ar: "أكشن", en: "Action", movie: "Action", tv: "Action & Adventure", Icon: Flame, deep: "#5c0d12", mid: "#e23b2e", glow: "#ff7a59" },
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama", Icon: Drama, deep: "#0c1a4a", mid: "#2c5fd6", glow: "#6fa8ff" },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy", Icon: FaceGrinning, deep: "#7a3a05", mid: "#f4a024", glow: "#ffd166" },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime", Icon: FingerprintPattern, deep: "#111b2b", mid: "#4a6584", glow: "#9fb4cc" },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null, Icon: Hourglass, deep: "#3d0716", mid: "#c8234a", glow: "#ff7b8f" },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null, Icon: Skull, deep: "#160303", mid: "#7a1010", glow: "#d04848" },
  { key: "romance", ar: "رومانسي", en: "Romance", movie: "Romance", tv: null, Icon: Heart, deep: "#4f0a2c", mid: "#d93b7f", glow: "#ff9cc8" },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: null, Icon: Compass, deep: "#0a3320", mid: "#2f9e5a", glow: "#8fe3a0" },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy", Icon: Rocket, deep: "#04302f", mid: "#13a3a1", glow: "#6ff2e2" },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: null, Icon: Castle, deep: "#250b4f", mid: "#7c3fd0", glow: "#c9a2ff" },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery", Icon: VenetianMask, deep: "#15133f", mid: "#5052c9", glow: "#9ea4ff" },
  { key: "animation", ar: "رسوم متحركة", en: "Animation", movie: "Animation", tv: "Animation", Icon: Rabbit, deep: "#3a0f5e", mid: "#b84ad6", glow: "#ffb0ea" },
  { key: "family", ar: "عائلي", en: "Family", movie: "Family", tv: "Family", Icon: Users, deep: "#07343a", mid: "#1f9e96", glow: "#8ff0d6" },
  { key: "kids", ar: "أطفال", en: "Kids", movie: null, tv: "Kids", Icon: Balloon, deep: "#0a3f80", mid: "#3fb3f0", glow: "#ffe27a" },
  { key: "history", ar: "تاريخي", en: "History", movie: "History", tv: null, Icon: Landmark, deep: "#3d230a", mid: "#b07a2a", glow: "#f2d08a" },
  { key: "war", ar: "حرب", en: "War", movie: "War", tv: "War & Politics", Icon: Swords, deep: "#1d290b", mid: "#6d8a35", glow: "#c6d99a" },
  { key: "documentary", ar: "وثائقي", en: "Documentary", movie: "Documentary", tv: "Documentary", Icon: Video, deep: "#3a2814", mid: "#b98a4a", glow: "#f0d6a8" },
  { key: "music", ar: "موسيقى", en: "Music", movie: "Music", tv: null, Icon: Music, deep: "#3d0848", mid: "#b62ccb", glow: "#f2a6ff" },
  { key: "western", ar: "الغرب الأمريكي", en: "Western", movie: "Western", tv: "Western", Icon: Mountain, deep: "#43200a", mid: "#cc6f2a", glow: "#ffc690" },
];

// v280: "All" - every title of the kind, whatever its genre (asks the server for no genre).
export const ALL_GENRE: Genre = {
  key: "all",
  ar: "الكل",
  en: "All",
  movie: null,
  tv: null,
  Icon: Clapperboard,
  deep: "#1e1450",
  mid: "#6d4fe0",
  glow: "#c4b5fd",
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
