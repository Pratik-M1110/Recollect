# Recollect

**Remember what, not where.**

Recollect is an Android app for the Instagram reels and posts you save. Save in one tap, never pick a folder, and find a reel again by whatever you remember about it.

---

## Why I built this

I save a lot on Instagram: coding tips, interview prep, recipes, workouts, money hacks, government schemes, places to visit. Saving is easy. Finding something again is not:

- I had dozens of Instagram collections and couldn't remember which one held what.
- Picking a folder at the moment of saving was a small chore, so I often skipped it, and the save got lost in "All posts".
- I'd remember *what* a reel was about ("that sliding-window trick", "the site that shows unclaimed money"), never *where* I put it.
- Saved reels became a graveyard. I saved things to learn from and never opened them again.

Recollect turns that graveyard into a personal library you can search and learn from.

## How it helps

- **Search instead of scrolling.** Type what you remember in plain words ("I want to learn dsa", "paneer recipe", "resume tips") and get every matching reel back.
- **No folders to manage.** The app sorts reels into topics by what they're about, using captions, hashtags, creators and your old Instagram folder names.
- **Rediscover what you saved.** Home brings back "Did you know?" facts from captions, "On this day" saves and reels you haven't watched yet. Discover is a swipeable feed made only of *your* saves.
- **Keep what you learned.** Add notes to a reel. The "What I've learned" journal keeps them even after you delete the reel.
- **Stay out of the endless feed.** Reels play inside Recollect, so revisiting a save doesn't pull you into Instagram's feed.

## Features

| | |
|---|---|
| **Share to save** | In Instagram tap **Share → Recollect**. A small card confirms the save and guesses a topic. No decision needed. |
| **Import your history** | Load Instagram's *Download your information* export (JSON). Your existing saves and collection names come in; re-importing adds only new items. |
| **Automatic topics** | On-device keyword rules plus a small classifier that learns from reels already sorted. |
| **Search** | Searches across captions, titles, tags, creators, notes and dates. |
| **Home & Discover** | Topic tiles, "Did you know?" cards, a feed of your own reels, "More like this". |
| **Reel detail** | Plays the reel in the app and shows the creator, caption, topics, your notes and an *Open in Instagram* button. |
| **Journal & History** | Every note grouped by reel; recently watched reels grouped by day. |
| **Ask Claude** *(optional)* | With your own Anthropic API key: summarise a reel, ask questions about it, keep a learning journal. |
| **AI listens** *(optional, per reel)* | With your own OpenAI API key: while a reel plays in the app, Recollect captures only the app's own audio, gets one transcript and deletes the audio. The text then works in search and with Claude. |

## Privacy

- **Everything stays on your phone.** Saves live in a local SQLite database. There's no Recollect server and no account.
- **No Instagram password.** Recollect never asks for it. If you choose to sign in so licensed-music reels can play, you sign in on Instagram's own login page inside the app's web view. Recollect never sees the password.
- **No video downloads.** Reels play from Instagram's own player. Recollect stores links, captions and your notes, not videos.
- **API keys are optional** and stored in Android's secure storage. Your key is sent only to its own provider (Anthropic or OpenAI), and only when you use that feature.

---

## Install it on your phone

Recollect isn't on the Play Store. You either build it yourself, or someone who has built it sends you the APK file.

### Option A: install a ready APK

1. Get `app-release.apk` (from this repo's **Releases** page if one is published, or from whoever built it).
2. Copy it to your Android phone and open it.
3. When Android asks, allow *Install unknown apps* for your file manager or browser.
4. Tap **Install** and open Recollect.

### Option B: build it from source

**You need**

- A Windows, macOS or Linux computer
- [Node.js](https://nodejs.org) 20 or newer
- [Android Studio](https://developer.android.com/studio), which provides the Android SDK and Java (JDK 17)
- An Android phone with **USB debugging** on (*Settings → About phone →* tap *Build number* 7 times, then *Developer options → USB debugging*)

**Steps**

```bash
git clone https://github.com/Pratik-M1110/Recollect.git
cd Recollect/mobile
npm install

# Generate the native Android project (android/ isn't committed)
npx expo prebuild --platform android
```

**To build a standalone APK** (the app works without the computer):

```bash
cd android
./gradlew assembleRelease          # on Windows: gradlew.bat assembleRelease
# The APK is written to android/app/build/outputs/apk/release/app-release.apk
adb install -r app/build/outputs/apk/release/app-release.apk
```

**To develop with live reload instead:**

```bash
npx expo run:android               # builds the dev client, installs it on the connected phone, starts Metro
```

> Recollect uses a share target and a custom native module, so it **does not run in Expo Go**. Use one of the builds above.

> If Gradle downloads keep timing out ("Read timed out" from `repo.maven.apache.org`), add Google's Maven Central mirror, `https://maven-central.storage-download.googleapis.com/maven2/`, to the repositories in `android/build.gradle` and run the build again.

---

## How to use it

1. **Bring in your old saves (recommended first step).**
   In Instagram go to *Settings → Accounts Center → Your information and permissions → Download your information*. Choose your Instagram account, select only **Saved**, set the format to **JSON** and the date range to **All time**. When the download is ready (minutes to hours), open Recollect, tap **Import** and pick the `.zip` file.
2. **Save new reels.** On any reel or post tap **Share** (the paper plane), then **Share to… → Recollect**. Tip: long-press Recollect in the share sheet and pin it so it's always first.
3. **Find something.** Open **Search** and type what you remember, in your own words.
4. **Browse.** **Topics** shows everything grouped by subject. **Discover** is a swipe feed of your saves. **Home** surfaces things worth another look.
5. **Learn from it.** Open a reel to watch it, add a note, or tap *Open in Instagram*.
6. **Optional AI.** In settings, paste an Anthropic API key to turn on *Ask Claude*, and/or an OpenAI key to turn on *AI listens*. Each screen shows the approximate cost. Both are pay-per-use on your own account.

---

## Tech

- **React Native + Expo** (TypeScript), Android first
- `expo-share-intent` for the Android share target
- `expo-sqlite` for on-device storage
- `react-native-webview` for Instagram's public embed player
- A small custom Expo module (`mobile/modules/rc-listen`) for Android playback capture
- `@anthropic-ai/sdk` for the optional Claude features

```
mobile/
  App.tsx            app shell and tab bar
  src/
    screens/         Home, Discover, Search, Topics, Detail, Import, Journal, …
    db.ts            SQLite schema and queries
    importer.ts      Instagram export (.zip) parser
    topics.ts        topic rules
    fit.ts           small learned classifier
    facts.ts         "Did you know?" picker
    embed.tsx        Instagram embed player and caption/cover reader
    claude.ts        optional Ask Claude
    listen.ts        optional AI listens
  modules/rc-listen  native Android audio capture module
```

## Status

A personal project that I use every day, built for one person on one phone. It has no accounts, no sync and no server. To move to a new phone, build or install the app there and import your Instagram export again.

Not affiliated with Instagram or Meta.
