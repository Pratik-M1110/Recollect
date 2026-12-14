Recollect: project brief
Recollect is a mobile app that saves Instagram reels and posts and makes them easy to find again. Core principle: remember what, not where. The user never picks a folder; the app sorts and search finds.

The problem
Instagram users save reels into many collections, forget what they saved, and can't remember which folder it's in. Choosing a folder at save time is itself friction.

Tech stack (decided)
Mobile: React Native with Expo (TypeScript), Android first (target users mostly in India, on Android).
Share target needs native config → use an Expo development build (expo-dev-client), not Expo Go.
Share intent library: expo-share-intent (or equivalent config plugin).
Backend: Spring Boot 3, Java 21, Maven.
Database: PostgreSQL + pgvector (one DB for data and semantic search). Do NOT use MySQL.
Local dev: Postgres runs in Docker (pgvector/pgvector image).
AI: a cheap LLM for categorising, titling, summarising; an embedding model for search by meaning; a vision model for screenshots and cover images.
How content gets in
Share → Recollect (main path). User taps Instagram's share icon, picks Recollect. A transparent activity shows a 2-second "Saved ✓ · looks like Fitness" card, then disappears. No decision required. Optional: Change category, voice note.
Bulk import (MVP onboarding). User requests Instagram's "Download your information" export (JSON, Saved, All time) and picks the zip in the app. Parse saved_collections.json (folder names → categories, items, save dates, creator) and saved_posts.json (all saves incl. unfiled). Folder names become starting categories; a reel in two folders gets both tags; deduplicate by reel URL so re-imports only add new items. The export file layout changes over time: parse defensively. Export has links but NO captions.
Screenshot (later, opt-in). Needs photo-library permission; expect Play review friction.
Not doing: hooking Instagram's Save button (impossible), collecting or storing the user's Instagram password, scraping behind login (violates terms), downloading or storing reel videos (copyright, Meta policy).
Playback exception (decided by the developer, 2026-12-11, personal use): the user may sign in to Instagram once on Instagram's own login page inside a WebView, so licensed-music reels play in the app instead of redirecting to Instagram. Recollect never sees or stores the password; the session cookie stays in the WebView. Use the signed-in session only to play the reel the user is watching (Instagram's own reel page); background reading (captions, covers) stays on the public embed. Nothing in the player ever opens the Instagram app.

How sorting works (layers, cheapest first)
Instagram folder name from the import (strongest signal).
Creator → category learning (if @x's reels were in "Gym", future @x reels → Fitness).
Readable text: caption, hashtags, cover image (opened on the phone after share), screenshots via OCR / vision.
AI combines everything → categories, tags, readable title, short summary, embedding, confidence score.
High confidence → filed silently. Low confidence → "Unsorted" / optional Quick sort. Quick sort must never become a chore.
Every user correction trains the creator mapping.
Spoken words in videos: NOT in MVP. Measure first (share 50 real reels and check how many give a usable caption + cover).
Summaries
Only from real text (caption, screenshot, user note). Show the source ("Built from the caption and your screenshot"). With no text, show title, creator and tags plus "Add a screenshot to get a summary". Never invent a summary.

Screens (designs exist in the artifact "Recollect Save & Quick Sort")
Save card (2 s auto-dismiss, countdown bar, Change, Voice note)
Save card expanded (category chips, multi-select, note + mic, Done)
Quick sort (one reel at a time, Instagram embed player, 2×3 category grid, best guess highlighted, Skip)
All sorted (counts per category, "learned N new creators")
Library home ("I remember something…" search bar, category filters, Forgotten gem card, recent saves grid)
Search (vague-memory search, "Why this matched", related saves)
Reel detail (embed, title, creator, date, tags, quick summary, key points, user note, Remind me, Open in Instagram, More like this) Style: clean, light, one blue accent, buttons ≥ 44px.
MVP scope
Login
Import the Instagram export (folders → tags)
Share a link (and optionally a screenshot) to the app, with quick tags or a note
Text recognition on screenshots
Search across text, tags, notes, creator and date
Open the original post Phase 2: semantic/AI search, summaries, reminders.
Milestones
Repo setup: mobile/ (Expo) + backend/ (Spring Boot) + docker-compose.yml (Postgres + pgvector).
Week-1 spike: share a reel to the app on a real Android phone and log exactly what Instagram sends (URL? text?).
Silent-save share flow plus the save card.
Export import plus folder → category mapping.
Library plus basic search.
Enrichment worker (caption/cover → AI → tags, title, summary).
Quick sort plus creator learning.
Competition
Karakeep, MyMemo, Cubox, Raindrop. Our edge is being Instagram-native: one-step import of existing folders, screenshot understanding, search by creator and date.

Working conventions
The developer is comfortable with Java and React. Explain Android or Expo native specifics when they come up.
Keep the MVP small; verify assumptions (what Instagram actually sends) before building on them.