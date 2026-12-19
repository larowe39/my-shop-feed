import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ListingSortOrder } from "../lib/listingPrice";

type Props = {
  order: ListingSortOrder;
  onChange: (order: ListingSortOrder) => void;
  defaultLabel: string;
  label: string;
};

export function ListingPriceSort({ order, onChange, defaultLabel, label }: Props) {
  const choices = [
    { id: "default", text: defaultLabel },
    { id: "price_low", text: "Price: low to high" },
    { id: "price_high", text: "Price: high to low" },
  ] as const;
  return (
    <View style={styles.orders} accessibilityLabel={label}>
      {choices.map(({ id, text }) => (
        <Pressable key={id} accessibilityRole="button" accessibilityLabel={`${label}: ${text}`}
          accessibilityState={{ selected: order === id }} aria-pressed={order === id}
          onPress={() => onChange(id)} style={[styles.choice, id === order && styles.selected]}>
          <Text style={[styles.choiceText, id === order && styles.selectedText]}>{text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  orders: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 44, justifyContent: "center", borderRadius: 22, paddingHorizontal: 12, backgroundColor: "#eee" },
  selected: { backgroundColor: "#161616" },
  choiceText: { fontSize: 13, fontWeight: "700", color: "#161616" },
  selectedText: { color: "#fff" },
});
