# PepperBee

Static single-page website for PepperBee (`index.html`), with all images, fonts, styles, scripts, and vendor libraries bundled locally under `assets/`.

## Preview

With Node.js installed, double-click `start.cmd` on Windows or run `npm start` from this folder. Open http://127.0.0.1:4174/. Set `PORT` to choose a different starting port; the server automatically tries the next available port when it is busy. Serve the files over HTTP so the browser can load the JavaScript modules.

## Style changes

Edit `assets/css/main.source.css`. Run `npm ci` and `npm run build:css` to regenerate `assets/css/main.css`. Tailwind applies layout and typography utilities within the existing selectors. The compiled stylesheet ships in the repository, so installing packages is only required when rebuilding it.

For static hosting, deploy `index.html` and `assets/`.
