import {
  Baby,
  Compass,
  Drama,
  Eye,
  Ghost,
  Heart,
  HeartPulse,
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
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama", Icon: Drama, deep: "#0a1633", mid: "#1d4ed8", glow: "#7dd3fc" },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy", Icon: PartyPopper, deep: "#3a1d04", mid: "#c2410c", glow: "#fde047" },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime", Icon: Search, deep: "#0b0f19", mid: "#334155", glow: "#94a3b8" },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null, Icon: HeartPulse, deep: "#1a0b0b", mid: "#7f1d1d", glow: "#fca5a5" },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null, Icon: Ghost, deep: "#050505", mid: "#450a0a", glow: "#ef4444" },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery", Icon: Eye, deep: "#120a24", mid: "#3730a3", glow: "#a5b4fc" },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy", Icon: Rocket, deep: "#03201f", mid: "#0f766e", glow: "#22d3ee" },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: null, Icon: WandSparkles, deep: "#1f0a2e", mid: "#7e22ce", glow: "#e9d5ff" },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: null, Icon: Compass, deep: "#132605", mid: "#3f6212", glow: "#bef264" },
  { key: "animation", ar: "رسوم متحركة", en: "Animation", movie: "Animation", tv: "Animation", Icon: Sparkles, deep: "#1e0b4b", mid: "#6d28d9", glow: "#f0abfc" },
  { key: "family", ar: "عائلي", en: "Family", movie: "Family", tv: "Family", Icon: Users, deep: "#062636", mid: "#0e7490", glow: "#5eead4" },
  { key: "kids", ar: "أطفال", en: "Kids", movie: null, tv: "Kids", Icon: Baby, deep: "#082f49", mid: "#0284c7", glow: "#fef08a" },
  { key: "romance", ar: "رومانسي", en: "Romance", movie: "Romance", tv: null, Icon: Heart, deep: "#3b0430", mid: "#be185d", glow: "#f9a8d4" },
  { key: "history", ar: "تاريخي", en: "History", movie: "History", tv: null, Icon: Landmark, deep: "#241104", mid: "#92400e", glow: "#fcd34d" },
  { key: "war", ar: "حرب", en: "War", movie: "War", tv: "War & Politics", Icon: Swords, deep: "#151a0c", mid: "#4d5b26", glow: "#d9f99d" },
  { key: "documentary", ar: "وثائقي", en: "Documentary", movie: "Documentary", tv: "Documentary", Icon: Video, deep: "#171412", mid: "#57534e", glow: "#fbbf24" },
  { key: "music", ar: "موسيقى", en: "Music", movie: "Music", tv: null, Icon: Music, deep: "#2a0a1f", mid: "#a21caf", glow: "#f5d0fe" },
  { key: "western", ar: "وسترن", en: "Western", movie: "Western", tv: "Western", Icon: Mountain, deep: "#2a1606", mid: "#a16207", glow: "#fed7aa" },
];

export function genresFor(kind: SectionKind): Genre[] {
  return GENRES.filter((g) => (kind === "movie" ? g.movie : g.tv));
}

export function genreQuery(genre: Genre, kind: SectionKind): string | undefined {
  return (kind === "movie" ? genre.movie : genre.tv) ?? undefined;
}

// The language filter on a genre's page ("all" first).
export const FILTER_LANGUAGES = ["ar", "en", "tr", "ko", "hi", "ja", "es", "fr", "zh", "ru", "it", "de", "fa"];
