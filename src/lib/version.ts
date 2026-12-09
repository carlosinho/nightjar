// The app version. package.json is its only source: bump it there, and tag releases with the same number as v<version>.
// Bundled at build time; only this module imports it, on the server.
import pkg from "../../package.json";

export const APP_VERSION: string = pkg.version;
