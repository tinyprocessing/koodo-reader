// ES-RU Dictionary module for Koodo Reader (main process)
// Isolated module — loaded via require() in main.js
// Uses better-sqlite3 which is already a dependency of Koodo Reader

const { ipcMain } = require("electron");
const path = require("path");
const Database = require("better-sqlite3");
const https = require("https");

let db = null;

function getDb() {
  if (db) return db;
  // In production, the db ships alongside the app
  // In dev, it's in src/esru/
  const isDev = require("electron-is-dev");
  const dbPath = isDev
    ? path.join(__dirname, "rues.db")
    : path.join(process.resourcesPath, "esru", "rues.db");
  db = new Database(dbPath, { readonly: false });
  // Ensure favTimestamp column exists
  try {
    db.exec(
      "ALTER TABLE dict ADD COLUMN favTimestamp INTEGER DEFAULT 0"
    );
  } catch (e) {
    // Column already exists
  }
  return db;
}

function registerHandlers() {
  // Search the local dictionary
  ipcMain.handle("esru-search", (event, query) => {
    if (!query || query.trim().length < 2) return { results: [] };
    const searchText = query.trim();
    const database = getDb();
    const stmt = database.prepare(
      `SELECT _id, word_id, word, lang, translations, isFav
       FROM dict
       WHERE word LIKE ? || '%'
       ORDER BY length(word), word COLLATE NOCASE
       LIMIT 50`
    );
    const results = stmt.all(searchText).map((row) => ({
      id: row._id,
      wordId: row.word_id,
      word: row.word,
      lang: row.lang,
      translations: row.translations,
      isFav: row.isFav === 1,
    }));
    return { results };
  });

  // Toggle favorite
  ipcMain.handle("esru-toggle-fav", (event, { id, isFav }) => {
    const database = getDb();
    if (isFav) {
      database
        .prepare("UPDATE dict SET isFav = 1, favTimestamp = ? WHERE _id = ?")
        .run(Date.now(), id);
    } else {
      database.prepare("UPDATE dict SET isFav = 0 WHERE _id = ?").run(id);
    }
    return { ok: true };
  });

  // Fetch from Multitran (online fallback)
  ipcMain.handle("esru-multitran", (event, word) => {
    return new Promise((resolve) => {
      const encoded = encodeURIComponent(word);
      const url = `https://www.multitran.com/m.exe?ll1=2&ll2=5&l2=5&s=${encoded}`;

      const req = https.get(
        url,
        { headers: { "User-Agent": "Mozilla/5.0" }, timeout: 10000 },
        (res) => {
          let data = "";
          res.on("data", (chunk) => (data += chunk));
          res.on("end", () => {
            try {
              const entries = parseMultitran(data);
              resolve({ entries });
            } catch (e) {
              resolve({ entries: [] });
            }
          });
        }
      );
      req.on("error", () => resolve({ entries: [] }));
      req.on("timeout", () => {
        req.destroy();
        resolve({ entries: [] });
      });
    });
  });

  // Google Translate for phrases/sentences
  ipcMain.handle("esru-gtranslate", (event, { text, sl, tl }) => {
    return new Promise((resolve) => {
      const encoded = encodeURIComponent(text);
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl || "es"}&tl=${tl || "ru"}&dt=t&dt=bd&q=${encoded}`;

      const req = https.get(
        url,
        { headers: { "User-Agent": "Mozilla/5.0" }, timeout: 10000 },
        (res) => {
          let data = "";
          res.on("data", (chunk) => (data += chunk));
          res.on("end", () => {
            try {
              const json = JSON.parse(data);
              const translated = json[0]
                .map((s) => s[0])
                .filter(Boolean)
                .join("");
              const dict = [];
              if (json[1]) {
                json[1].forEach((entry) => {
                  dict.push({
                    pos: entry[0] || "",
                    terms: entry[1] || [],
                  });
                });
              }
              resolve({ translated, dict, ok: true });
            } catch (e) {
              resolve({ translated: "", dict: [], ok: false });
            }
          });
        }
      );
      req.on("error", () => resolve({ translated: "", dict: [], ok: false }));
      req.on("timeout", () => {
        req.destroy();
        resolve({ translated: "", dict: [], ok: false });
      });
    });
  });
}

function parseMultitran(html) {
  const entries = [];
  const rowPattern =
    /<tr>\s*<td\s+class="subj"[^>]*>([\s\S]*?)<\/td>\s*<td\s+class="trans[^"]*"[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/g;
  let match;
  while ((match = rowPattern.exec(html)) !== null) {
    const category = match[1].replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();
    const transHtml = match[2];
    const linkPattern = /<a[^>]*>([^<]+)<\/a>/g;
    const translations = [];
    let linkMatch;
    while ((linkMatch = linkPattern.exec(transHtml)) !== null) {
      const t = linkMatch[1].trim();
      if (t) translations.push(t);
    }
    if (translations.length > 0) {
      entries.push({ category, translations });
    }
  }
  return entries;
}

module.exports = { registerHandlers };
