// Public site configuration.
// The Supabase anon key is designed to be public: Row Level Security in
// supabase/schema.sql decides what it can read and write.
window.ARCADE_CONFIG = {
  supabaseUrl: "https://fmxdwklrnjveukzykngn.supabase.co",
  supabaseAnonKey: "sb_publishable_HZd_RtAxRzjkBRGgNIycpw_ba2vjeBs",

  // Used only if the backend is unreachable or has no "drop" setting.
  // Monday 14 Dec 2026, 10:00 AM Eastern (EST = UTC-5).
  dropFallback: {
    title: "Krillion",
    at: "2026-12-14T15:00:00Z",
    url: "",
    game_slug: "krillion"
  }
};
