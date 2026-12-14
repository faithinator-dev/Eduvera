const test = require("node:test");
const assert = require("node:assert/strict");
const { startServer } = require("../config/startup");

test("server begins listening only after database connection succeeds", async () => {
  const events = [];
  const server = { listening: true };

  const result = await startServer({
    connect: async () => { events.push("database"); },
    listen: () => { events.push("listen"); return server; },
    logger: { info: (message) => events.push(message), error: () => {} },
  });

  assert.deepEqual(events, ["database", "DATABASE_READY", "listen"]);
  assert.equal(result, server);
});

test("server does not listen when database connection fails", async () => {
  let listened = false;
  const logs = [];

  await assert.rejects(
    startServer({
      connect: async () => { throw new Error("private database URI detail"); },
      listen: () => { listened = true; },
      logger: { info: () => {}, error: (...args) => logs.push(args) },
    }),
    /database is unavailable/
  );

  assert.equal(listened, false);
  assert.deepEqual(logs, [["DATABASE_STARTUP_FAILED:", "Error"]]);
  assert.equal(JSON.stringify(logs).includes("private database URI"), false);
});
