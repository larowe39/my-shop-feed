const covers = {
  fashion: { color: "#373044", icon: "shirt-outline" },
  shoes: { color: "#3A3029", icon: "footsteps-outline" },
  watches: { color: "#353B45", icon: "watch-outline" },
  automotive: { color: "#342E38", icon: "car-sport-outline" },
  home: { color: "#403524", icon: "home-outline" },
  electronics: { color: "#263746", icon: "hardware-chip-outline" },
  outdoors: { color: "#293E34", icon: "leaf-outline" },
  beauty: { color: "#462F3A", icon: "sparkles-outline" },
  fitness: { color: "#343A2B", icon: "fitness-outline" },
  accessories: { color: "#39314B", icon: "pricetag-outline" },
} as const;
const fallback = { color: "#30323B", icon: "images-outline" } as const;

export function categoryCover(category: string) {
  return Object.hasOwn(covers, category) ? covers[category as keyof typeof covers] : fallback;
}
