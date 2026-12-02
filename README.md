# isan-3374-to-do-app-demo

A one-page to-do app in plain HTML, CSS and JavaScript, with one shared list.

- Everyone with the address can read the list.
- People who log in with the passcode can add, tick and delete tasks.

| File | What it does |
|---|---|
| `index.html` | The page |
| `worker.js` | The server: checks the passcode and keeps the tasks |
| `wrangler.jsonc` | The settings for Cloudflare, with the database |

The passcode is not in this repository. After the first deploy, add it in Cloudflare as a secret
named `PASSCODE`. Until then, nobody can write.
