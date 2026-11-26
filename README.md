# NBFC Deal Wire

Live tracker of M&A, stake deals, alliances and buy-outs among RBI-regulated NBFCs.

- `index.html` – the page (reads `news.json`)
- `news.json` – data file, rebuilt automatically
- `scripts/update.mjs` – fetches feeds and filters deal news
- `.github/workflows/update.yml` – runs the script about every 30 minutes

## Setup
1. Upload all files (keep the folder structure, including the hidden `.github` folder) to a public repo.
2. Settings > Pages > Deploy from branch > main > / (root).
3. Settings > Actions > General > Workflow permissions > Read and write permissions > Save.
4. Actions tab > "Update NBFC deal news" > Run workflow (first run fills the page).
