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
// deeper one of the same colour at the bottom. v306: same hues, clearer - the bottom corner no longer
// falls to near black.
const GENRES: Genre[] = [
  { key: "action", ar: "أكشن", en: "Action", movie: "Action", tv: "Action & Adventure", Icon: Flame, deep: "#a00a26", mid: "#f01f35", glow: "#ff6a3d" },
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama", Icon: Drama, deep: "#1c1f9c", mid: "#2a55ee", glow: "#5b9bff" },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy", Icon: FaceGrinning, deep: "#c44606", mid: "#fb7d14", glow: "#ffc02e" },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime", Icon: FingerprintPattern, deep: "#123c80", mid: "#1b74c9", glow: "#45bdf0" },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null, Icon: Hourglass, deep: "#860a35", mid: "#e01a55", glow: "#ff5f7e" },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null, Icon: Skull, deep: "#64060d", mid: "#c0141c", glow: "#f5403f" },
  { key: "romance", ar: "رومانسي", en: "Romance", movie: "Romance", tv: null, Icon: Heart, deep: "#960f52", mid: "#ea2a7c", glow: "#ff70ab" },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: null, Icon: Compass, deep: "#08703c", mid: "#14b552", glow: "#4fe886" },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy", Icon: Rocket, deep: "#0c4f93", mid: "#0aa3bf", glow: "#1cf0d6" },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: null, Icon: Castle, deep: "#4a14a0", mid: "#8a35ee", glow: "#c088ff" },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery", Icon: VenetianMask, deep: "#291d92", mid: "#4d42e2", glow: "#8b92ff" },
  { key: "animation", ar: "رسوم متحركة", en: "Animation", movie: "Animation", tv: "Animation", Icon: Rabbit, deep: "#5e22b4", mid: "#b745f2", glow: "#ff6bc8" },
  { key: "family", ar: "عائلي", en: "Family", movie: "Family", tv: "Family", Icon: Users, deep: "#08686a", mid: "#0fb39d", glow: "#36f2c4" },
  { key: "kids", ar: "أطفال", en: "Kids", movie: null, tv: "Kids", Icon: Balloon, deep: "#1553c4", mid: "#35a2ff", glow: "#ffd84a" },
  { key: "history", ar: "تاريخي", en: "History", movie: "History", tv: null, Icon: Landmark, deep: "#8a4a0c", mid: "#d68a1c", glow: "#ffc64f" },
  { key: "war", ar: "حرب", en: "War", movie: "War", tv: "War & Politics", Icon: Swords, deep: "#3c5a10", mid: "#729a22", glow: "#b5dc50" },
  { key: "documentary", ar: "وثائقي", en: "Documentary", movie: "Documentary", tv: "Documentary", Icon: Video, deep: "#743c14", mid: "#c4762f", glow: "#f5b566" },
  { key: "music", ar: "موسيقى", en: "Music", movie: "Music", tv: null, Icon: Music, deep: "#74129a", mid: "#c42ae4", glow: "#f571ff" },
  { key: "western", ar: "الغرب الأمريكي", en: "Western", movie: "Western", tv: "Western", Icon: Mountain, deep: "#98390c", mid: "#e56e20", glow: "#ffa65a" },
];

// v280: "All" - every title of the kind, whatever its genre (asks the server for no genre).
export const ALL_GENRE: Genre = {
  key: "all",
  ar: "الكل",
  en: "All",
  movie: null,
  tv: null,
  Icon: Clapperboard,
  deep: "#4417a0",
  mid: "#7a32ee",
  glow: "#b197ff",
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
