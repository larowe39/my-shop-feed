import { Ionicons } from "@expo/vector-icons";
import React, { useRef } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

export type CategorySearchBarProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  onClear?: () => void;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
};

export function CategorySearchBar({
  value,
  onChangeText,
  placeholder = "Search items or brands...",
  onClear,
  inputRef,
}: CategorySearchBarProps) {
  const localInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const inputControl = inputRef ?? localInput;
  const handleClear = () => {
    if (Platform.OS === "web") inputControl.current?.focus();
    onChangeText("");
    if (onClear) onClear();
  };

  return (
    <View style={styles.container}>
      <Ionicons name="search-outline" size={16} color="#666" style={styles.icon} accessible={false} />
      <TextInput
        ref={inputControl}
        value={value}
        onChangeText={onChangeText}
        accessibilityLabel={placeholder.replace(/\.{3}$/, "")}
        placeholder={placeholder}
        placeholderTextColor="#888"
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="never"
        returnKeyType="search"
      />
      {value.length > 0 && (
        <Pressable
          onPress={handleClear}
          style={styles.clearButton}
          accessibilityRole="button"
          accessibilityLabel="Clear search text"
        >
          <Ionicons name="close-circle" size={16} color="#666" accessible={false} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f5f5f5",
    borderWidth: 1,
    borderColor: "#e8e8e8",
    borderRadius: 12,
    paddingLeft: 12,
    paddingRight: 4,
    minHeight: 48,
  },
  icon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    fontSize: 14,
    color: "#111",
    paddingVertical: 0,
  },
  clearButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
