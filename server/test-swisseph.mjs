import swePkg from "swisseph";
const swe = swePkg?.default || swePkg;
console.log("node", process.version);
console.log("swisseph OK", !!swe);
console.log("keys", Object.keys(swe).slice(0, 15));
