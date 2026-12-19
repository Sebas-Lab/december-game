// This short-lived test deployment intentionally exposes the host controls publicly.
process.env.PUBLIC_HOST_MODE = "true";
process.env.PERSIST_DECK_USAGE = "false";
process.env.NETLIFY_STATIC_MEDIA = "true";

// includedFiles in this source config are resolved from this entrypoint's directory.
// Keep runtime JSON and existing short game effects in the server package;
// card media (images and category audio clips) is published separately as static files.
export const config = {
  includedFiles: [
    "../../content/catalog.json",
    "../../content/**/*.json",
    "../../public/*.html",
    "../../public/*.css",
    "../../public/*.js",
    "../../sounds/*.mp3",
  ],
};

// Import after setting deployment-only flags: server.js reads them at startup.
const { default: server } = await import("../../server.js");

export default server;
