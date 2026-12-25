# MapSnap — Google Maps Photo Link Previewer

A lightweight, static web tool (works 100% free on **GitHub Pages**) to preview and download high-resolution photos from Google Maps URLs.

## Features
- **Instant Client-Side Extraction:** Supports full Google Maps photo URLs (`!1sAF1Qip...`), `googleusercontent.com` links, and Street View URLs (`panoid`).
- **Short Link Support:** Resolves `maps.app.goo.gl` share links via CORS proxy (with optional custom Cloudflare Worker proxy setting).
- **Resolution Selector:** Switch between Original (`=s0`), 4K, Full HD, HD, and Medium.
- **Recent History:** Saves your recent previews locally in browser `localStorage`.

## How to Host Free on GitHub Pages

1. Create a new repository on [GitHub](https://github.com/new) (e.g. `mapsnap`).
2. Push this folder to GitHub:
   ```bash
   git remote add origin https://github.com/<YOUR_USERNAME>/mapsnap.git
   git branch -M main
   git push -u origin main
   ```
3. Open your repository on GitHub → **Settings** → **Pages**.
4. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
5. Your website will be live at `https://<YOUR_USERNAME>.github.io/mapsnap/`.

## How to Update Your Website Later

Whenever you make any change to `index.html`, `style.css`, or `app.js`, run:

```bash
git add .
git commit -m "Update website"
git push
```

GitHub Pages will automatically rebuild and update your live website within ~1 minute.
