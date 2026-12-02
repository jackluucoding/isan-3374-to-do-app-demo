// The server. It sends the page and keeps the tasks in the database.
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
  await makeTable(env);

  if (method === "GET" && path === "/api/tasks") {
    return json(await listTasks(env));
  }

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
    const id = Number(match[1]);
    // Edit the text, tick or untick the task, or both.
    if (typeof body.text === "string") {
      const text = body.text.trim();
      if (text === "" || text.length > MAX_TEXT) {
        return json({ error: "A task needs 1 to " + MAX_TEXT + " characters." }, 400);
      }
      await env.DB.prepare("UPDATE tasks SET text = ? WHERE id = ?").bind(text, id).run();
    }
    if (typeof body.done === "boolean") {
      await env.DB.prepare("UPDATE tasks SET done = ? WHERE id = ?").bind(body.done ? 1 : 0, id).run();
    }
    return json(await listTasks(env));
  }
  if (match && method === "DELETE") {
    await env.DB.prepare("DELETE FROM tasks WHERE id = ?").bind(Number(match[1])).run();
    return json(await listTasks(env));
  }

  return json({ error: "Not found" }, 404);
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
