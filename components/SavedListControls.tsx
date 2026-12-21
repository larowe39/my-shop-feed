import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import type { useSavedPhotoLists } from "../hooks/use-saved-photo-lists";
import { CollectedPhotoDragGhost, useCollectionWebDrag } from "./CollectionWebDrag";
import type { CollectionTouch } from "../lib/privateCollectionDrop";
import type { Product } from "../hooks/ProductsContext";
import { privateCollectionStorageCopy } from "../lib/privateCollectionCopy";

type Lists = ReturnType<typeof useSavedPhotoLists>;

export function SavedListControls({ state, onChoose, standalone = false, independent = false }: {
  state: Lists; onChoose: (id: number | null) => void; standalone?: boolean; independent?: boolean;
}) {
  const [name, setName] = useState("");
  const [editor, setEditor] = useState<{ listId: number | null } | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const active = state.activeList;
  const resetEditor = () => { setEditor(null); setName(""); };
  const changeList = (id: number | null) => {
    resetEditor();
    setConfirming(null);
    onChoose(id);
  };
  return (
    <View style={styles.frame}>
      {!standalone && <Pressable style={styles.action} accessibilityRole="button" accessibilityState={{ expanded: state.expanded }}
        onPress={state.toggle}>
        <Text style={styles.actionText}>Private lists</Text>
      </Pressable>}
      {active && <Text style={styles.hint}>Showing list: {active.name}</Text>}
      {(standalone || state.expanded) && <View style={styles.section}>
        <Text style={styles.hint}>{privateCollectionStorageCopy({ web: Platform.OS === "web", independent, surface: "profile" })}</Text>
        {state.phase === "loading" && <Text accessibilityLiveRegion="polite" style={styles.hint}>Opening private lists…</Text>}
        {state.message && <Text accessibilityRole="alert" style={styles.hint}>{state.message}</Text>}
        {state.phase === "error" && (
          <Pressable accessibilityRole="button" style={styles.action} onPress={() => void state.load()}>
            <Text style={styles.actionText}>Retry private lists</Text>
          </Pressable>
        )}
        {state.phase === "ready" && <>
          {!!state.lists.length && (
            <View style={styles.choices}>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: !active }} aria-pressed={!active}
                style={[styles.pill, !active && styles.selected]} onPress={() => changeList(null)}>
                <Text style={styles.actionText}>{standalone ? "All collections" : "All saved photos"}</Text>
              </Pressable>
              {state.lists.map((list) => (
                <Pressable key={list.id} accessibilityRole="button" accessibilityLabel={`Open private list: ${list.name}`}
                  accessibilityState={{ selected: active?.id === list.id }} aria-pressed={active?.id === list.id}
                  style={[styles.pill, active?.id === list.id && styles.selected]}
                  onPress={() => changeList(list.id)}>
                  <Text style={styles.actionText}>{list.name}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {editor ? (
            <View style={styles.section}>
              <TextInput accessibilityLabel="Private list name" value={name} onChangeText={setName} editable={!state.pending}
                maxLength={72} placeholder="For example, Workshop ideas" placeholderTextColor="#666" style={styles.name} />
              <View style={styles.choices}>
                <Pressable accessibilityRole="button" disabled={!name.trim() || state.pending} style={styles.action}
                  onPress={async () => {
                    const draft = editor.listId === null ? { kind: "create" as const, name }
                      : { kind: "rename" as const, listId: editor.listId, name };
                    if (await state.change(draft)) resetEditor();
                  }}>
                  <Text style={styles.actionText}>{editor.listId === null ? "Create list" : "Save list name"}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={state.pending} style={styles.action} onPress={resetEditor}>
                  <Text style={styles.actionText}>{editor.listId === null ? "Cancel new list" : "Cancel rename"}</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.choices}>
              <Pressable accessibilityRole="button" disabled={state.pending} style={styles.action}
                onPress={() => { setConfirming(null); setEditor({ listId: null }); }}>
                <Text style={styles.actionText}>New private list</Text>
              </Pressable>
              {active && (
                <Pressable accessibilityRole="button" disabled={state.pending} style={styles.action}
                  onPress={() => { setConfirming(null); setName(active.name); setEditor({ listId: active.id }); }}>
                  <Text style={styles.actionText}>Rename this list</Text>
                </Pressable>
              )}
            </View>
          )}
          {!!active && !editor && (confirming === active.id ? (
            <View>
              <Text style={styles.hint}>{independent ? "Remove this collection? This won’t change Saved." : "Remove this list? Your photos will stay in Saved."}</Text>
              <View style={styles.choices}>
                <Pressable accessibilityRole="button" disabled={state.pending} style={styles.action}
                  onPress={async () => {
                    if (await state.change({ kind: "delete", listId: active.id })) { setConfirming(null); onChoose(null); }
                  }}>
                  <Text style={styles.actionText}>Delete private list</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={state.pending} style={styles.action} onPress={() => setConfirming(null)}>
                  <Text style={styles.actionText}>Keep private list</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable accessibilityRole="button" disabled={state.pending} style={styles.action} onPress={() => setConfirming(active.id)}>
              <Text style={styles.actionText}>Remove this list</Text>
            </Pressable>
          ))}
        </>}
      </View>}
    </View>
  );
}

export function SavedPhotoListPicker({ product, state, onClose, allowCreateList = false, previewUri, independent = false, dragStart }: {
  product: Product; state: Lists; onClose: () => void; allowCreateList?: boolean; previewUri?: string; independent?: boolean; dragStart?: CollectionTouch;
}) {
  const title = useId();
  const { height } = useWindowDimensions();
  const [failedPreview, setFailedPreview] = useState<string | null>(null);
  const showPreview = previewUri && previewUri !== failedPreview;
  const done = useRef<React.ComponentRef<typeof Pressable>>(null);
  const createButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const listName = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [createdName, setCreatedName] = useState<string | null>(null);
  const panel = useRef<React.ComponentRef<typeof View>>(null);
  const actions = useRef(state);
  useLayoutEffect(() => { actions.current = state; }, [state]);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const drag = useCollectionWebDrag(dragStart, panel, (id) => {
    const current = actions.current;
    const list = current.lists.find((choice) => choice.id === id);
    if (!mounted.current || !list || current.phase !== "ready" || current.pending || list.photoIds.includes(product.id)) return;
    void current.change({ kind: "membership", listId: id, photoId: product.id, included: true }).then((ok) => {
      if (ok && mounted.current) setCreatedName(list.name);
    });
  });
  const closeEditor = () => {
    setCreating(false);
    setName("");
    if (Platform.OS === "web") requestAnimationFrame(() => {
      const node: unknown = createButton.current;
      if (node instanceof HTMLElement && node.isConnected &&
          (document.activeElement === document.body || !document.activeElement?.isConnected)) node.focus({ preventScroll: true });
    });
  };
  return (
    <Modal transparent visible onRequestClose={onClose} animationType="none"
      {...(Platform.OS === "web" ? { "aria-labelledby": title } : {})}
      onShow={() => {
        if (Platform.OS === "web") requestAnimationFrame(() => {
          const node: unknown = done.current;
          if (node instanceof HTMLElement && node.isConnected) node.focus({ preventScroll: true });
        });
      }}>
      <KeyboardAvoidingView style={styles.overlay} enabled={Platform.OS === "ios"} behavior="padding">
        <View ref={panel} accessibilityViewIsModal style={styles.panel}>
          <Text nativeID={title} accessibilityRole="header" style={styles.actionText}>{independent ? "Organize photo" : "Organize saved photo"}</Text>
          {dragStart && <Text style={styles.hint}>Drag to a list, or lift your finger and tap one.</Text>}
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
            {showPreview ? <Image accessibilityLabel={`Photo selected: ${product.title}`} accessible
              testID="collection-held-photo-preview" resizeMode="contain" source={{ uri: previewUri }}
              onError={() => setFailedPreview(previewUri)} style={[styles.heldPhoto, { height: Math.min(178, Math.round(height * 0.24)) }]} />
              : <Text style={styles.hint}>{product.title}</Text>}
            {state.message && <Text accessibilityRole="alert" style={styles.hint}>{state.message}</Text>}
            {state.phase === "loading" && <Text accessibilityLiveRegion="polite" style={styles.hint}>Opening private lists…</Text>}
            {state.phase === "error" && (
              <Pressable accessibilityRole="button" style={styles.action} onPress={() => void state.load()}>
                <Text style={styles.actionText}>Retry private lists</Text>
              </Pressable>
            )}
            {allowCreateList && state.phase === "ready" && (
              <View style={styles.section}>
                <Text style={styles.hint}>{privateCollectionStorageCopy({ web: Platform.OS === "web", independent, surface: "picker" })}</Text>
                {!!createdName && <Text accessibilityLiveRegion="polite" style={styles.hint}>Added to {createdName}.</Text>}
                {creating ? (
                  <View style={styles.section}>
                    <TextInput ref={listName} autoFocus accessibilityLabel="Name for the new private list"
                      value={name} onChangeText={setName} maxLength={72} editable={!state.pending} style={styles.name}
                      placeholder="For example, Workshop ideas" placeholderTextColor="#666" />
                    <View style={styles.choices}>
                      <Pressable accessibilityRole="button" disabled={!name.trim() || state.pending} style={styles.action}
                        onPress={async () => {
                          const trimmed = name.normalize("NFKC").trim().replace(/\s+/g, " ");
                          if (await state.change({ kind: "create-and-add", name, photoId: product.id })) {
                            setCreatedName(trimmed);
                            closeEditor();
                          }
                        }}>
                        <Text style={styles.actionText}>Create list and add photo</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" disabled={state.pending} style={styles.action} onPress={closeEditor}>
                        <Text style={styles.actionText}>Cancel new list</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Pressable ref={createButton} accessibilityRole="button" style={styles.action} disabled={state.pending}
                    onPress={() => { setCreatedName(null); setCreating(true); }}>
                    <Text style={styles.actionText}>New list for this photo</Text>
                  </Pressable>
                )}
              </View>
            )}
            {state.phase === "ready" && state.lists.map((list) => {
              const included = list.photoIds.includes(product.id);
              return (
                <Pressable key={list.id} accessibilityRole="button" disabled={state.pending}
                  nativeID={dragStart && !included && !state.pending ? `collection-drop-${list.id}` : undefined}
                  accessibilityLabel={`${included ? "Remove from" : "Add to"} list: ${list.name}`}
                  accessibilityState={{ selected: included, disabled: state.pending }}
                  style={[styles.pill, (included || drag?.overId === list.id) && styles.selected]}
                  onPress={() => void state.change({ kind: "membership", listId: list.id, photoId: product.id, included: !included })}>
                  <Text style={styles.actionText}>{list.name}{included ? " · Added" : ""}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable ref={done} accessibilityRole="button" style={styles.action} onPress={onClose}>
            <Text style={styles.actionText}>Done organizing</Text>
          </Pressable>
        </View>
        {showPreview && drag && <CollectedPhotoDragGhost point={drag.current} uri={previewUri} />}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 1, borderColor: "#E2E9E3", borderRadius: 10, paddingHorizontal: 10, paddingBottom: 2 },
  section: { gap: 6, marginBottom: 6 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  action: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4, alignSelf: "flex-start" },
  actionText: { color: "#244A39", fontWeight: "700" },
  pill: { minHeight: 44, paddingHorizontal: 10, justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "#D6E2D8" },
  selected: { backgroundColor: "#DCEDE1", borderColor: "#567E66" },
  hint: { color: "#46584D", lineHeight: 20 },
  name: { minHeight: 44, paddingHorizontal: 10, borderWidth: 1, color: "#202B24", borderColor: "#819787", borderRadius: 8 },
  overlay: { flex: 1, justifyContent: "center", padding: 16, backgroundColor: "#151B16A8" },
  panel: { borderRadius: 12, width: "100%", maxWidth: 420, alignSelf: "center", maxHeight: "92%", backgroundColor: "#fff", padding: 16, gap: 10 },
  heldPhoto: { width: "100%", borderRadius: 9, backgroundColor: "#edf1ec" },
  list: { flexGrow: 0, flexShrink: 1 },
  listContent: { gap: 10 },
});
