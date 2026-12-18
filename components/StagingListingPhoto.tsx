import { fetch as expoFetch } from "expo/fetch";
import { Image } from "expo-image";
import React, { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../hooks/AuthContext";
import { readStagingListingPhoto, stagingListingPhotoRequest } from "../lib/stagingListingPhotos";

type Props = {
  uri: string;
  sellerId?: string | null;
  style: object;
  resizeMode: "cover" | "contain" | "stretch" | "repeat" | "center";
};

export function StagingListingPhoto({ uri, sellerId, style, resizeMode }: Props) {
  const { session } = useAuth();
  const token = session?.access_token;
  const requestUrl = stagingListingPhotoRequest(
    uri, sellerId, session?.user.id,
    process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS,
  )?.href;
  const [result, setResult] = useState<{ requestUrl: string; token: string; source: string | null }>();
  const [decodeFailed, setDecodeFailed] = useState<string>();

  useEffect(() => {
    setResult(undefined);
    setDecodeFailed(undefined);
    const apikey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!requestUrl || !token || !apikey) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let disposed = false;
    let temporaryUrl: string | undefined;
    async function load() {
      let source: string | null = null;
      try {
        if (!requestUrl || !token || !apikey) return;
        const request = Platform.OS === "web" ? fetch : expoFetch;
        const response = await request(requestUrl, {
          method: "GET", headers: { apikey, Authorization: `Bearer ${token}` },
          cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal,
        });
        if (response.url && response.url !== requestUrl) return;
        const photo = await readStagingListingPhoto(response);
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
        // Never retry with the public URL or expose backend response details.
      } finally {
        clearTimeout(timeout);
        if (!disposed && requestUrl && token) setResult({ requestUrl, token, source });
      }
    }
    void load();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
      if (temporaryUrl) URL.revokeObjectURL(temporaryUrl);
    };
  }, [requestUrl, token]);

  const current = result && result.requestUrl === requestUrl && result.token === token ? result : null;
  if (current?.source && decodeFailed !== current.source) {
    const source = current.source;
    return <Image
      accessibilityLabel="Private listing photo"
      source={{ uri: source }}
      cachePolicy="none"
      contentFit={resizeMode === "stretch" ? "fill" : resizeMode === "repeat" ? "cover" : resizeMode === "center" ? "scale-down" : resizeMode}
      onError={() => setDecodeFailed(source)}
      style={style}
    />;
  }
  return (
    <View style={[style, styles.placeholder]}>
      <Text>{requestUrl && token && !current ? "Loading private photo…" : "Private photo unavailable"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { justifyContent: "center", alignItems: "center", backgroundColor: "#f3f3f3" },
});
