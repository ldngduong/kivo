# Kivo Clipper (Manifest V3)

Minimal Chromium/Firefox extension for saving the active browser tab directly to your self-hosted Kivo Bookmarks (`POST /api/v1/capture/bookmark`) or Quick-Capture Inbox (`POST /api/v1/inbox`).

## Install Locally (Chrome / Edge / Brave / Arc)

1. In Kivo, open **Settings -> Personal Access Tokens** and create a token with the `capture` scope.
2. Open `chrome://extensions` in your browser and enable **Developer mode**.
3. Click **Load unpacked** and select this `extensions/kivo-clipper` directory.
4. Click the Kivo Clipper toolbar icon, open **Settings**, enter your Kivo API URL (for example `https://kivo-api.example.com/api/v1`) and paste your `kivo_...` token.
