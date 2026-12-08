# SnapBooth

SnapBooth is a client-side photobooth for making classic four-photo strips. Photos and edits stay in the browser session.

## Setup and development

Use Node.js 22.12 or later and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL shown by Vite. The browser requests camera access when you select **Camera** or retake a photo. The upload workflow accepts JPEG, PNG and WebP images up to 20 MB and 40 megapixels each.

## Build and deployment

```sh
npm run build
npm run preview
```

Deploy the contents of `dist/` to an HTTPS static host such as Vercel, Netlify or Cloudflare Pages. Use `npm run build` as the build command and `dist` as the publish directory. The app expects to run at the root of its origin. Camera permissions require HTTPS or localhost and depend on browser and device settings. Open the site on the device with the camera. A remote desktop only sees cameras available to that remote machine. For a cloud preview, set `VITE_DEVICE_BROWSER_URL` to its HTTPS URL at build time to show a link for opening the booth in the device’s own browser.

## Tests

```sh
npx playwright install chromium firefox
npm test
```

The suite checks the four-photo capture flow, uploads, permission recovery, selection by camera device, synthetic capture and retakes, editor controls, native-resolution PNG and JPEG export, and layout at a 320 px viewport. The PNG test checks equality against the edited composition. Set `SNAPBOOTH_TEST_URL` to run the suite against an already running server.

## Implementation notes and limitations

- The editor and export both render the same project model to a native-resolution canvas. The Classic Strip layout is defined in `src/model.ts`; locally bundled original sticker artwork is in `src/stickers.ts`. The sample photos are generated previews.
- After camera permission is granted, select a camera from **Camera device**. If the browser exposes only its default camera, the selector offers that device.
- The preview prepares PNG and JPEG before enabling **Download image**. **Show image to save** opens an image in the page for long-press or right-click saving. **Share image** also appears on devices that support file sharing.
- Projects are held in memory for the current tab. Download before refreshing or closing the tab to keep a copy.
