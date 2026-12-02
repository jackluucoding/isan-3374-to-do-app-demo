// The server. It sends the page, keeps the tasks in the database,
// and checks the passcode before anyone can change a task.
import page from "./index.html";

const MAX_TEXT = 120;
const MAX_TASKS = 200;

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const method = request.method;

    if (method === "GET" && (path === "/" || path === "/index.html")) {
      return new Response(page, {
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }
    if (!path.startsWith("/api/")) {
      return new Response("Not found", { status: 404 });
    }

    try {
      return await handleApi(request, env, path, method);
    } catch (error) {
      console.error(error);
      return json({ error: "Something went wrong on the server." }, 500);
    }
  }
};

async function handleApi(request, env, path, method) {
  // Reading the list needs no passcode.
  if (method === "GET" && path === "/api/tasks") {
    await makeTable(env);
    return json(await listTasks(env));
  }

  // Everything below this line needs the passcode.
  if (!env.PASSCODE) {
    return json({ error: "The passcode is not set up on the server yet." }, 503);
  }
  if (!(await passcodeIsRight(request, env))) {
    return json({ error: "That passcode is not right." }, 401);
  }

  if (method === "POST" && path === "/api/login") {
    return json({ ok: true });
  }

  await makeTable(env);

  if (method === "POST" && path === "/api/tasks") {
    const body = await readBody(request);
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (text === "" || text.length > MAX_TEXT) {
      return json({ error: "A task needs 1 to " + MAX_TEXT + " characters." }, 400);
    }
    const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM tasks").first();
    if (total.n >= MAX_TASKS) {
      return json({ error: "The list is full. Delete a task first." }, 400);
    }
    await env.DB.prepare("INSERT INTO tasks (text, done) VALUES (?, 0)").bind(text).run();
    return json(await listTasks(env), 201);
  }

  if (method === "POST" && path === "/api/clear-done") {
    await env.DB.prepare("DELETE FROM tasks WHERE done = 1").run();
    return json(await listTasks(env));
  }

  const match = path.match(/^\/api\/tasks\/(\d+)$/);
  if (match && method === "PUT") {
    const body = await readBody(request);
    await env.DB.prepare("UPDATE tasks SET done = ? WHERE id = ?")
      .bind(body.done === true ? 1 : 0, Number(match[1]))
      .run();
    return json(await listTasks(env));
  }
  if (match && method === "DELETE") {
    await env.DB.prepare("DELETE FROM tasks WHERE id = ?").bind(Number(match[1])).run();
    return json(await listTasks(env));
  }

  return json({ error: "Not found" }, 404);
}

// Compare fixed-length hashes, so the time taken says nothing about the passcode.
async function passcodeIsRight(request, env) {
  const header = request.headers.get("Authorization") || "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = await hash(given);
  const b = await hash(env.PASSCODE);
  let difference = 0;
  for (let i = 0; i < a.length; i++) {
    difference |= a[i] ^ b[i];
  }
  return difference === 0;
}

async function hash(text) {
  const bytes = new TextEncoder().encode(text);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

async function makeTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0)"
  ).run();
}

async function listTasks(env) {
  const { results } = await env.DB.prepare("SELECT id, text, done FROM tasks ORDER BY id").all();
  return results.map(function (row) {
    return { id: row.id, text: row.text, done: row.done === 1 };
  });
}

async function readBody(request) {
  try {
    return (await request.json()) || {};
  } catch (error) {
    return {};
  }
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
