// Emberwake Relief — content tables. Every number in the title is real:
// 12 sorties, 36 storm gates (3 per sortie), 9 island strips,
// 18 refits (6 parts x 3 tiers), 24 feats.
export const ISLANDS = [
  { name: "Kalawea Ashfall", strip: "Ember Strip", x: 0.08, y: 0.62, r: 0.16 },
  { name: "Ternwick", strip: "Gullwater Strip", x: 0.24, y: 0.44, r: 0.11 },
  { name: "Sulphur Cay", strip: "Yellowstone Strip", x: 0.38, y: 0.66, r: 0.10 },
  { name: "Marrow Reef", strip: "Boneflat Strip", x: 0.46, y: 0.34, r: 0.12 },
  { name: "Vesper Isle", strip: "Lantern Strip", x: 0.58, y: 0.55, r: 0.13 },
  { name: "Cinderhook", strip: "Hookpoint Strip", x: 0.66, y: 0.30, r: 0.10 },
  { name: "Palewater", strip: "Milkbay Strip", x: 0.76, y: 0.62, r: 0.11 },
  { name: "Stormmother", strip: "Eye Wall Strip", x: 0.84, y: 0.40, r: 0.14 },
  { name: "Lastlight", strip: "Dawnbreak Strip", x: 0.94, y: 0.58, r: 0.10 },
];

// cargo, weather (0 calm .. 3 ash front), wind (kt crosswind), reward salvage
export const SORTIES = [
  { id: 1, from: 0, to: 1, cargo: "insulin crates", weather: 0, wind: 4, reward: 60, title: "First Light Insulin" },
  { id: 2, from: 1, to: 2, cargo: "burn dressings", weather: 1, wind: 7, reward: 75, title: "Sulphur Dressings" },
  { id: 3, from: 2, to: 3, cargo: "antivenom vials", weather: 1, wind: 9, reward: 90, title: "Marrow Antivenom" },
  { id: 4, from: 3, to: 4, cargo: "oxygen bottles", weather: 2, wind: 12, reward: 110, title: "Vesper Oxygen Run" },
  { id: 5, from: 4, to: 5, cargo: "surgical kits", weather: 2, wind: 14, reward: 130, title: "Cinderhook Surgery" },
  { id: 6, from: 5, to: 6, cargo: "plasma coolers", weather: 2, wind: 16, reward: 150, title: "Palewater Plasma" },
  { id: 7, from: 6, to: 7, cargo: "vaccine drums", weather: 3, wind: 19, reward: 180, title: "Into the Eye Wall" },
  { id: 8, from: 7, to: 8, cargo: "dialysis filters", weather: 3, wind: 21, reward: 210, title: "Lastlight Filters" },
  { id: 9, from: 8, to: 4, cargo: "blood packs", weather: 2, wind: 15, reward: 190, title: "Blood Over Vesper" },
  { id: 10, from: 4, to: 7, cargo: "field hospital tents", weather: 3, wind: 23, reward: 240, title: "Tents for Stormmother" },
  { id: 11, from: 7, to: 0, cargo: "evacuee letters + medicine", weather: 3, wind: 25, reward: 280, title: "Letters Home" },
  { id: 12, from: 0, to: 8, cargo: "the dawn serum", weather: 3, wind: 28, reward: 360, title: "Dawn Serum Final" },
];

export const REFIT_PARTS = [
  { key: "engine", name: "Ember Engine", icon: "ENG", tiers: ["Stock radial", "Turbo radial", "Ash-proof turbine"], effect: "+thrust & top speed" },
  { key: "floats", name: "Reef Floats", icon: "FLT", tiers: ["Wood floats", "Alloy floats", "Shock-keel floats"], effect: "softer landings" },
  { key: "tank", name: "Long Tank", icon: "TNK", tiers: ["Standard tank", "Belly tank", "Wing bladder tanks"], effect: "+fuel reserve" },
  { key: "hull", name: "Storm Hull", icon: "HUL", tiers: ["Canvas skin", "Riveted skin", "Ash-armour skin"], effect: "-storm damage" },
  { key: "gyro", name: "Gyro Compass", icon: "GYR", tiers: ["Magnetic compass", "Gyro compass", "Storm gyro + radar"], effect: "steadier in crosswind" },
  { key: "pod", name: "Cargo Pod", icon: "POD", tiers: ["Canvas sling", "Chute pod", "Guided drop pod"], effect: "wider drop zone" },
];
export const REFIT_COST = [0, 90, 220]; // salvage per tier
export const REFIT_TIME = [0, 9, 14]; // ramp minutes per tier — the front gets closer

export const CREW = [
  { name: "Mara Vane", role: "Pilot/Nav", initials: "MV", color: "#ffc44d", skill: 3, station: "cockpit",
    line: "Ash on the wind. We fly anyway — the islands are waiting." },
  { name: "Tobin Reef", role: "Engineer", initials: "TR", color: "#7dd7ff", skill: 2, station: "pod",
    line: "Cargo lashed, pod armed. Call the drop when the zone is green." },
  { name: "Sela Ash", role: "Radio", initials: "SA", color: "#ffb3d9", skill: 3, station: "tower",
    line: "Stormmother tower: crosswind rising, strip lamps lit for you." },
];

export const FEATS = [
  "First sortie flown", "First storm gate threaded", "All 3 gates in one sortie",
  "Perfect cargo drop", "Feather landing", "Crosswind landing 15kt+",
  "Sortie finished with 90% hull", "Sortie finished on reserve fuel",
  "6 sorties complete", "All 12 sorties complete", "First refit bought",
  "A part at tier 3", "All 18 refits owned", "Gold medal earned",
  "3 gold medals", "No gate missed in a sortie", "Diverted and still delivered",
  "Pushed through an ash front", "Landed at Stormmother", "Landed at Lastlight",
  "1,000 salvage earned", "5,000 points in one sortie", "Night dusk landing",
  "Dawn Serum delivered",
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
