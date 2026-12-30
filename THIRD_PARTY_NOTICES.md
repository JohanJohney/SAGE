# Third-Party Notices

S.A.G.E. is released under the MIT License (see `LICENSE`). It includes or is built with the following third-party components.

## Manrope (font), SIL Open Font License 1.1
`src/fonts/manrope.woff2` is the Manrope typeface (variable weight 200 to 800, version 4.504, a 280-glyph subset in WOFF2 form).
The font file's own metadata reads: "Copyright 2019 The Manrope Project Authors (https://github.com/sharanda/manrope)".
The upstream project is published by Google Fonts as "Copyright 2018 The Manrope Project Authors (https://github.com/googlefonts/manrope)".
Manrope is licensed under the SIL Open Font License, Version 1.1, which has no Reserved Font Name. The complete license text is in
[`src/fonts/OFL.txt`](src/fonts/OFL.txt) and ships with the font. The font is used as published (subsetting only); it has not been redesigned.
## Electron and Chromium, MIT and various open source licenses
The packaged application runs on [Electron](https://www.electronjs.org) (MIT License, Copyright (c) Electron contributors and GitHub Inc.),
which includes Chromium and Node.js. Their licenses are shipped with the application build as `LICENSE.electron.txt` and `LICENSES.chromium.html`.

## Build tooling (not distributed inside the app)
[electron-builder](https://www.electron.build) (MIT) is used to create the installer and the portable `.exe`. The installer is built with [NSIS](https://nsis.sourceforge.io) (zlib/libpng license).

## Artwork
The logo, emblem and wallpapers in `design/` and `src/images/` are original S.A.G.E. branding, not third-party material. They are covered by [ASSETS_LICENSE.md](ASSETS_LICENSE.md).
