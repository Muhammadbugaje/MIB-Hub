# In-browser test report

Run with Playwright (Chromium 124, headless) against the Vite dev server.

| run | reached in-game |
| --- | --- |
| desktop 1440x900 | true |
| phone 390x844 (touch) | true |

Real errors (excluding PlayCanvas vertex-stream asserts and the dev-only `/api` save 404): **2**

## Errors
- [desktop] Failed to load resource: the server responded with a status of 404 (Not Found)
- [phone] Failed to load resource: the server responded with a status of 404 (Not Found)

## Screenshots
- `01-desktop-*` desktop: title, menu, creator, in-game
- `02-phone-*` phone (touch emulation): title, menu, creator, in-game