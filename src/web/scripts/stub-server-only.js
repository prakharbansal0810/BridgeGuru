// Preload hook for ts-node (see package.json's prisma:seed script). Outside
// Next's own bundler there's no "react-server" export condition to pick
// server-only's empty.js — plain node `require` resolution falls to its
// default export, which unconditionally throws. prisma/seed.ts pulls in
// lib/server/identity/password.ts, which (like every lib/server/* file)
// imports "server-only" purely as a server/client boundary marker; that
// boundary doesn't exist in a one-off seed script run, so short-circuit the
// require to a no-op before anything else loads it.
const Module = require("module");
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "server-only") return {};
  return originalLoad.apply(this, arguments);
};
