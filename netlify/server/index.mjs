// This short-lived test deployment intentionally exposes the host controls publicly.
process.env.PUBLIC_HOST_MODE = "true";
process.env.PERSIST_DECK_USAGE = "false";
process.env.NETLIFY_STATIC_MEDIA = "true";

// Import after setting the deployment-only flags: server.js reads them at startup.
const { default: server } = await import("../../server.js");

export default server;
