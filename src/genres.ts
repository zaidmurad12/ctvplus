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
// v298: jewel colours (the owner's pick) - a strong saturated tone in the top corner running into a
// deeper one of the same colour at the bottom.
const GENRES: Genre[] = [
  { key: "action", ar: "أكشن", en: "Action", movie: "Action", tv: "Action & Adventure", Icon: Flame, deep: "#6e0618", mid: "#e0182d", glow: "#ff5a36" },
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama", Icon: Drama, deep: "#13135e", mid: "#2547d0", glow: "#4f8bff" },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy", Icon: FaceGrinning, deep: "#8a2c04", mid: "#f27313", glow: "#ffb627" },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime", Icon: FingerprintPattern, deep: "#0c2347", mid: "#1d5fa0", glow: "#3fa7d6" },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null, Icon: Hourglass, deep: "#4a0519", mid: "#c9184a", glow: "#ff4d6d" },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null, Icon: Skull, deep: "#2b0406", mid: "#a4161a", glow: "#e5383b" },
  { key: "romance", ar: "رومانسي", en: "Romance", movie: "Romance", tv: null, Icon: Heart, deep: "#5a0730", mid: "#d1206b", glow: "#ff5c9d" },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: null, Icon: Compass, deep: "#053d22", mid: "#16a34a", glow: "#4ade80" },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy", Icon: Rocket, deep: "#0a2f5c", mid: "#0b8fa6", glow: "#19e0c8" },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: null, Icon: Castle, deep: "#2a0a5e", mid: "#7b2cd9", glow: "#b478ff" },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery", Icon: VenetianMask, deep: "#160f52", mid: "#4338ca", glow: "#7c83ff" },
  { key: "animation", ar: "رسوم متحركة", en: "Animation", movie: "Animation", tv: "Animation", Icon: Rabbit, deep: "#3b1475", mid: "#a43be0", glow: "#ff5fc1" },
  { key: "family", ar: "عائلي", en: "Family", movie: "Family", tv: "Family", Icon: Users, deep: "#053a3a", mid: "#0f9f8c", glow: "#2ee6b8" },
  { key: "kids", ar: "أطفال", en: "Kids", movie: null, tv: "Kids", Icon: Balloon, deep: "#0d3b8f", mid: "#2f9bff", glow: "#ffd23f" },
  { key: "history", ar: "تاريخي", en: "History", movie: "History", tv: null, Icon: Landmark, deep: "#4a2506", mid: "#b8741a", glow: "#f5b942" },
  { key: "war", ar: "حرب", en: "War", movie: "War", tv: "War & Politics", Icon: Swords, deep: "#1f2d08", mid: "#5f7f1f", glow: "#a3c94a" },
  { key: "documentary", ar: "وثائقي", en: "Documentary", movie: "Documentary", tv: "Documentary", Icon: Video, deep: "#3d1f0a", mid: "#a8642a", glow: "#e8a85c" },
  { key: "music", ar: "موسيقى", en: "Music", movie: "Music", tv: null, Icon: Music, deep: "#46085a", mid: "#b01fcf", glow: "#f062ff" },
  { key: "western", ar: "الغرب الأمريكي", en: "Western", movie: "Western", tv: "Western", Icon: Mountain, deep: "#4d1d05", mid: "#d0611c", glow: "#ff9a4d" },
];

// v280: "All" - every title of the kind, whatever its genre (asks the server for no genre).
export const ALL_GENRE: Genre = {
  key: "all",
  ar: "الكل",
  en: "All",
  movie: null,
  tv: null,
  Icon: Clapperboard,
  deep: "#1e0b4b",
  mid: "#6d28d9",
  glow: "#a78bfa",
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
