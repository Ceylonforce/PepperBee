# PepperBee

Static website for PepperBee, with the home page (`index.html`), menu (`menu.html`), and Happy Customers upload-preview page (`happy-customers.html`). Images, fonts, styles, scripts, and vendor libraries are bundled locally under `assets/`.

## Preview

With Node.js installed, double-click `start.cmd` on Windows or run `npm start` from this folder. Open http://127.0.0.1:4174/. Set `PORT` to choose a different starting port; the server automatically tries the next available port when it is busy. Serve the files over HTTP so the browser can load the JavaScript modules.

## Style changes

Edit `assets/css/main.source.css`. Run `npm ci` and `npm run build:css` to regenerate `assets/css/main.css`. Tailwind applies layout and typography utilities within the existing selectors. The compiled stylesheet ships in the repository, so installing packages is only required when rebuilding it.

The Happy Customers page creates local illustration-style previews only. Uploads are not sent or published; public sharing and AI conversion require a backend.

For static hosting, deploy `index.html`, `menu.html`, `happy-customers.html`, and `assets/`.
