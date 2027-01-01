> **Note:** This application is a fork of [xsaardo/Album-Art-Collage-Creator](https://github.com/xsaardo/Album-Art-Collage-Creator). The original project is usually deployed at https://xsaardo.github.io/Album-Art-Collage-Creator/

# Features
- Create a collage of album art by searching through the iTunes Search API (no API key required)
- Customize number of rows, columns, album art dimensions, background color and margins (all settings update live, no "Go" button needed)
- Seamless grid: no borders or gaps between album covers, centered on the screen
- Add covers from an iTunes search, by uploading or dragging an image file, or from a direct image URL
- Batch add: select or drop many images, or paste/load a text list with one album per line to search on iTunes; review and reorder the results, then place them in empty cells (adding rows if needed)
- Download the collage as a PNG
- Randomly shuffle artwork around ("Shuffle Images" button)
- Drag and drop albums to move them around (dropping on another cell swaps them)

![TopSongs2026.png](TopSongs2026.png "Sample album art collage")

# Changes compared to the original version
- **Search backend:** replaced the Last.fm API (whose key now returns error 33 "Pro Required") with the iTunes Search API, called directly with `fetch()`. No API key is needed.
- **Removed dependencies and secrets:** deleted the 1.4 MB Browserify `bundle.js` (which contained the `lastfmapi` library and the hardcoded Last.fm `api_key`/`secret`). `index.html` now loads `albumart.js` directly.
- **Error handling:** handles cancelled prompts, empty search results and network/HTTP errors with user-facing messages instead of uncaught exceptions. Covers are requested at 600x600.
- **Grid layout:** removed borders and spacing between images (fixed the invalid CSS `border` declaration) and centered the collage vertically and horizontally.
- **Album Art Size:** the input field is now actually applied to the grid.
- **Redesigned UI:** modern, responsive interface based on the layout of the original app (header with instructions, settings panel, collage area, footer with credits), with all settings always visible and applied live. All texts are in English.
- **New features:** "Shuffle Images", drag and drop, background color, margins and a "Download PNG" button that exports the collage as `collage.png` using a canvas.
- **Add album art dialog:** the browser `prompt()` was replaced by a modal dialog with three ways to add a cover: pick from up to 12 iTunes search results, upload or drag and drop an image file (also works by dropping a file directly on a grid cell), or load an image from a direct URL (the host must allow cross-origin use so the PNG export keeps working).
- **Batch add images:** a "Batch Add" dialog to upload or drop several image files at once, or to load a text/CSV list with one album per line that is searched on iTunes (pick another result per row with "Other..."); review and reorder the items, and place them either in the empty cells or replacing everything, optionally adding rows when there are not enough cells.
- **Code cleanup:** removed accidental globals, replaced inline `onclick` attributes with `addEventListener`, added `<meta charset="utf-8">`.

# Additional features to be added
- User profiles, saving/sharing collages
- Import playlists from music services or from export files to automatically generate collages
- Embedded music player
