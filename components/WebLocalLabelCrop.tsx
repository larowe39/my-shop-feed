import React, { useEffect, useRef, useState } from "react";
import { canPreviewLabelCrop, cropLocalWebLabel, DEFAULT_WEB_LABEL_CROP, normalizeWebLabelCrop, type WebLabelCrop } from "../lib/cropLocalWebLabel";

type Props = {
  photo: Blob;
  disabled: boolean;
  onInvalidate: () => void;
  onRead: (image: Blob) => void;
};

export function WebLocalLabelCrop({ photo, disabled, onInvalidate, onRead }: Props) {
  const [preview, setPreview] = useState("");
  const [stage, setStage] = useState<"opening" | "ready" | "cropping" | "unavailable">("opening");
  const [area, setArea] = useState<WebLabelCrop>(DEFAULT_WEB_LABEL_CROP);
  const action = useRef<AbortController | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let current = true;
    let objectUrl = "";
    setStage("opening");
    setPreview("");
    setArea(DEFAULT_WEB_LABEL_CROP);
    void canPreviewLabelCrop(photo).then((valid) => {
      if (!current) return;
      if (valid && typeof createImageBitmap === "function") {
        objectUrl = URL.createObjectURL(photo);
        setPreview(objectUrl);
        setStage("ready");
      } else setStage("unavailable");
    });
    return () => {
      current = false;
      action.current?.abort();
      action.current = null;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo]);

  useEffect(() => {
    if (disabled) {
      action.current?.abort();
      action.current = null;
    }
  }, [disabled]);

  const update = (next: WebLabelCrop) => {
    if (disabled || stage !== "ready") return;
    const normalized = normalizeWebLabelCrop(next);
    if (normalized) {
      onInvalidate();
      setArea(normalized);
    }
  };
  const readCrop = async () => {
    if (disabled || stage !== "ready" || action.current) return;
    onInvalidate();
    const controller = new AbortController();
    action.current = controller;
    setStage("cropping");
    const output = await cropLocalWebLabel(photo, area, controller.signal);
    if (controller.signal.aborted || action.current !== controller) return;
    action.current = null;
    if (!output) {
      setStage("unavailable");
      return;
    }
    setStage("ready");
    onRead(output);
  };

  const point = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(100, (event.clientX - box.left) * 100 / Math.max(1, box.width))),
      y: Math.max(0, Math.min(100, (event.clientY - box.top) * 100 / Math.max(1, box.height))),
    };
  };

  return (
    <section aria-label="Crop a label from the post photo" style={{ marginTop: 10, color: "#203629" }}>
      <p style={{ margin: "4px 0 8px", fontSize: 14 }}>Frame only the printed label. This makes a temporary crop for the reader without changing your post photo.</p>
      {preview && (
        <div style={{ position: "relative", maxWidth: 480, touchAction: "none" }}
          onPointerDown={(event) => {
            if (disabled || stage !== "ready" || !event.isPrimary || event.button !== 0) return;
            from.current = point(event);
            try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* percentage controls still work */ }
          }}
          onPointerCancel={() => { from.current = null; }}
          onPointerUp={(event) => {
            const start = from.current;
            from.current = null;
            if (!start) return;
            const end = point(event);
            const width = Math.abs(end.x - start.x), height = Math.abs(end.y - start.y);
            if (width >= 12 && height >= 12) update({
              left: Math.min(start.x, end.x), top: Math.min(start.y, end.y), width, height,
            });
          }}>
          <img alt="Your post photo with the selected label crop" src={preview} draggable={false}
            style={{ display: "block", width: "100%", height: "auto", pointerEvents: "none" }} />
          <div aria-hidden="true" style={{
            position: "absolute", left: area.left + "%", top: area.top + "%", width: area.width + "%",
            height: area.height + "%", border: "2px solid white", boxShadow: "0 0 0 2px #264432",
            background: "rgba(235,252,237,.10)", pointerEvents: "none", boxSizing: "border-box",
          }} />
        </div>
      )}
      {stage === "opening" && <p role="status">Opening a local preview…</p>}
      {stage === "unavailable" && <p role="status">This photo couldn’t be cropped here. You can choose a separate JPEG or PNG label photo.</p>}
      {(stage === "ready" || stage === "cropping") && (
        <fieldset style={{ margin: "8px 0", padding: 8, border: "1px solid #bec9b9" }} disabled={disabled || stage !== "ready"}>
          <legend>Crop controls (percent of the photo)</legend>
          {(["left", "top", "width", "height"] as const).map((key) => (
            <label key={key} style={{ display: "inline-block", margin: "3px 10px 3px 0" }}>
              {"Crop " + key + " "}
              <input type="number" step={1} min={key === "width" || key === "height" ? 12 : 0}
                max={key === "width" ? 100 - area.left : key === "height" ? 100 - area.top : 88}
                value={area[key]} onChange={(event) => {
                  if (event.currentTarget.value.trim()) update({ ...area, [key]: Number(event.currentTarget.value) });
                }} style={{ width: "4.4em", fontSize: 16 }} />
            </label>
          ))}
        </fieldset>
      )}
      <button type="button" disabled={disabled || stage !== "ready"}
        onClick={() => void readCrop()} style={{ padding: "10px 12px" }}>
        {stage === "cropping" ? "Preparing your crop…" : "Read this label crop privately"}
      </button>
    </section>
  );
}
