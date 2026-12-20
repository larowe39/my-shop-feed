import React from "react";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

const tabEntries = [
  { route: "index", title: "Feed", outline: "images-outline", filled: "images" },
  { route: "categories", title: "Categories", outline: "grid-outline", filled: "grid" },
  { route: "search", title: "Search", outline: "search-outline", filled: "search" },
  { route: "upload", title: "Upload", outline: "add-circle-outline", filled: "add-circle" },
  { route: "profile", title: "Profile", outline: "person-circle-outline", filled: "person-circle" },
] as const;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      {tabEntries.map(({ route, title, outline, filled }) => (
        <Tabs.Screen key={route} name={route} options={{
          title,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? filled : outline}
              color={typeof color === "number" ? undefined : color ?? undefined}
              size={size} accessible={false} aria-hidden
              testID={`pilot-tab-icon-${route}-${focused ? "active" : "idle"}`} />
          ),
        }} />
      ))}
    </Tabs>
  );
}
