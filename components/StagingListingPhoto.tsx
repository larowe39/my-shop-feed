import { fetch as expoFetch } from "expo/fetch";
import { Image } from "expo-image";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../hooks/AuthContext";
import {
  canRetryStagingListingPhotoStatus, MAX_STAGING_LISTING_PHOTO_RETRIES,
  readStagingListingPhoto, stagingListingPhotoRequest,
} from "../lib/stagingListingPhotos";

type Props = {
  uri: string;
  sellerId?: string | null;
  allowRetry?: boolean;
  style: object;
  resizeMode: "cover" | "contain" | "stretch" | "repeat" | "center";
};

type Result = { number: number; source: string | null; retryable: boolean };

export function StagingListingPhoto({ uri, sellerId, style, resizeMode, allowRetry = false }: Props) {
  const { session } = useAuth();
  const token = session?.access_token;
  const requestUrl = stagingListingPhotoRequest(
    uri, sellerId, session?.user.id,
    process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS,
  )?.href;
  const apikey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  // Rotate the instance when the authorized request changes, without putting
  // an access token in the React key. This drops old bytes and retry state.
  const [binding, setBinding] = useState({ requestUrl, token, apikey, generation: 0 });
  if (binding.requestUrl !== requestUrl || binding.token !== token || binding.apikey !== apikey) {
    setBinding({ requestUrl, token, apikey, generation: binding.generation + 1 });
    return null;
  }
  if (!requestUrl || !token || !apikey) {
    return (
      <View style={[style, styles.placeholder]}>
        <Text accessibilityLiveRegion="polite">Private photo unavailable</Text>
      </View>
    );
  }
  return <BoundListingPhoto key={binding.generation} {...{ requestUrl, token, apikey, style, resizeMode, allowRetry }} />;
}

function BoundListingPhoto({ requestUrl, token, apikey, style, resizeMode, allowRetry }:
  Pick<Props, "style" | "resizeMode"> & { requestUrl: string; token: string; apikey: string; allowRetry: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();
  const retryLockedFor = useRef<Result | null>(null);
  const [decodeFailed, setDecodeFailed] = useState<Result>();
  const presented = useRef<Result | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let disposed = false;
    let temporaryUrl: string | undefined;
    async function load() {
      let source: string | null = null;
      let retryable = false;
      let awaitingTransport = true;
      try {
        const request = Platform.OS === "web" ? fetch : expoFetch;
        const response = await request(requestUrl, {
          method: "GET", headers: { apikey, Authorization: `Bearer ${token}` },
          cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal,
        });
        if (response.url && response.url !== requestUrl) return;
        if (response.status !== 200) {
          retryable = canRetryStagingListingPhotoStatus(response.status);
          return;
        }
        const photo = await readStagingListingPhoto(response);
        awaitingTransport = false;
        if (!disposed && photo) {
          if (Platform.OS === "web") {
            temporaryUrl = URL.createObjectURL(new Blob([photo.bytes], { type: photo.mime }));
            source = temporaryUrl;
          } else {
            // Native preview only: pass the bytes in memory, never write a temp file.
            let binary = "";
            for (let i = 0; i < photo.bytes.length; i += 8192) {
              binary += String.fromCharCode(...photo.bytes.subarray(i, i + 8192));
            }
            source = `data:${photo.mime};base64,${btoa(binary)}`;
          }
        }
      } catch {
        // A request/stream error can offer one manual action, never a public
        // fallback. Decode/format issues aren't transport failures.
        retryable = awaitingTransport;
      } finally {
        clearTimeout(timeout);
        if (!disposed) setResult({ number: attempt, source, retryable });
      }
    }
    void load();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
      if (temporaryUrl) URL.revokeObjectURL(temporaryUrl);
    };
  }, [apikey, requestUrl, token, attempt]);

  const current = result?.number === attempt ? result : null;
  useLayoutEffect(() => {
    presented.current = current;
    return () => { presented.current = null; };
  }, [current]);
  const canRetry = Boolean(allowRetry && current?.retryable && attempt < MAX_STAGING_LISTING_PHOTO_RETRIES);
  const retry = () => {
    if (!canRetry || !current || retryLockedFor.current === current) return;
    retryLockedFor.current = current;
    setAttempt(attempt + 1);
  };
  if (current?.source && decodeFailed !== current) {
    const source = current.source;
    return <Image
      accessibilityLabel="Private listing photo"
      source={{ uri: source }}
      cachePolicy="none"
      contentFit={resizeMode === "stretch" ? "fill" : resizeMode === "repeat" ? "cover" : resizeMode === "center" ? "scale-down" : resizeMode}
      onError={() => { if (presented.current === current) setDecodeFailed(current); }}
      style={style}
    />;
  }
  return (
    <View style={[style, styles.placeholder]}>
      <Text accessibilityLiveRegion="polite">
        {!current ? "Loading private photo…" : "Private photo unavailable"}
      </Text>
      {canRetry && (
        <Pressable accessibilityRole="button" onPress={retry} style={styles.retry} hitSlop={6}>
          <Text style={styles.retryText}>Retry photo</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { justifyContent: "center", alignItems: "center", backgroundColor: "#f3f3f3" },
  retry: { paddingVertical: 8, paddingHorizontal: 12, marginTop: 6, borderRadius: 8, backgroundColor: "#222" },
  retryText: { color: "#fff", fontWeight: "600" },
});
