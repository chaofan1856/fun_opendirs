// Vocabulary of the fun directory, shared by server, client and admin code (no server-only imports).

/** How long a site keeps you busy, in minutes: a minute, a coffee break, an hour or more. */
export const MINUTES = [1, 10, 60] as const;
export type Minutes = (typeof MINUTES)[number];

/** What a visitor is in the mood for. Labels: d.moods in the dictionaries. */
export const MOODS = ["bored", "relax", "think", "learn", "nostalgia", "listen", "make"] as const;
export type Mood = (typeof MOODS)[number];

/** Content notes shown before the link. Labels: d.warnings. */
export const WARNINGS = ["FLASHING", "HORROR"] as const;
export type Warning = (typeof WARNINGS)[number];

/** Language of the site itself: none = nothing to read, multi = several languages. Labels: d.textLangs. */
export const TEXT_LANGS = ["none", "en", "zh", "multi"] as const;
export type TextLang = (typeof TEXT_LANGS)[number];

export const isMinutes = (v: unknown): v is Minutes => (MINUTES as readonly unknown[]).includes(v);
export const isMood = (v: unknown): v is Mood => (MOODS as readonly unknown[]).includes(v);

/** Fields the admin form may save (updateTool / createTool refuse anything else). */
export const TOOL_EDIT_KEYS = [
  "name", "url", "categoryId", "logoUrl", "imageUrl", "tagIds", "minutes", "moods", "sound", "warning", "textLang", "signup",
  "featured", "verified", "tagline", "description", "howto",
] as const;
/** Text fields kept per language. */
export const LOCALIZED_FIELDS = ["tagline", "description", "howto"] as const;

/** Line icons (24x24 stroke paths) of the built-in categories; a category added in the admin shows its emoji. */
export const CATEGORY_ICONS: Record<string, string> = {
  "play": "M7 8h10a4 4 0 0 1 4 4v2a3 3 0 0 1-5.4 1.8L14.500 14h-5l-1.100 1.800A3 3 0 0 1 3 14v-2a4 4 0 0 1 4-4zM8 10v3M6.500 11.500h3M16 11.500h.01",
  "create": "M4 20l1-4L16 5l3 3L8 19zM13.500 7.500l3 3",
  "sound": "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H5a1 1 0 0 1-1-1zM20 14h-3v5h2a1 1 0 0 0 1-1z",
  "world": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  "space": "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM8 15c-4 3-6 4-5 5s8-2 12-6 7-9 6-10-3 1-5 3",
  "learn": "M9 18h6M10 21h4M8.500 15a6 6 0 1 1 7 0v1h-7z",
  "data": "M4 20V10M10 20V4M16 20v-8M21 20H3",
  "retro": "M4 4h16v11H4zM9 19h6M12 15v4M7 7h4",
  "bored": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 10v.01M15 10v.01M8 14c2 3 6 3 8 0",
  "story": "M12 6c-2-2-5-2-8-1v13c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1zM12 6v13",
  "cn": "M5 5h14v14H5zM9 9h6v6H9zM12 5v14"
};
