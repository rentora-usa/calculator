// Offline fallback data, used when the backend isn't configured or can't be reached.
window.ARCADE_SEED = {
  games: [
    { slug: "serpent",  title: "Serpent",  category: "Arcade",  description: "Eat, grow, don't bite yourself. A clean take on the classic snake formula.", url: "games/serpent.html", plays: 420, created_at: "2026-11-02" },
    { slug: "brickfall", title: "Brickfall", category: "Arcade", description: "Bounce the ball, break every brick, keep the paddle moving.", url: "games/brickfall.html", plays: 365, created_at: "2026-11-09" },
    { slug: "drift",    title: "Drift",    category: "Action",  description: "Pilot a tiny ship through an endless field of drifting rocks.", url: "games/drift.html", plays: 512, created_at: "2026-11-20" },
    { slug: "pairs",    title: "Pairs",    category: "Puzzle",  description: "Flip cards, remember symbols, clear the board in as few moves as you can.", url: "games/pairs.html", plays: 230, created_at: "2026-11-27" },
    { slug: "krillion", title: "Krillion", category: "Featured", description: "The big one. Drops Monday at 10 AM ET.", url: "", plays: 0, created_at: "2026-12-14" }
  ],
  settings: {
    gotw: { slug: "drift" },
    drop: null
  },
  announcement: {
    id: "seed-1",
    message: "Krillion drops Monday at 10 AM ET. Favorite games now save on this device.",
    link: "",
    level: "info"
  }
};
