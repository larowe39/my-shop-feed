import { supabase } from "./supabase";
import { photoPublishDiagnostic } from "./photoPublishDiagnostic";

export type ModerationStatus =
  | "pending"
  | "approved"
  | "blurred"
  | "hidden"
  | "failed";

export type ProductModeration = {
  id?: string;
  product_id: string;
  status: ModerationStatus;
  risk_level?: "low" | "medium" | "high" | null;
  provider?: string | null;
  labels?: Record<string, unknown>;
  is_blurred: boolean;
  is_hidden: boolean;
  review_reason?: string | null;
  moderated_at?: string | null;
};

export async function createPendingModeration(productId: string) {
  const { error } = await supabase
    .from("product_moderation")
    .upsert(
      {
        product_id: productId,
        status: "pending",
        is_blurred: false,
        is_hidden: false,
      },
      {
        onConflict: "product_id",
      },
    );

  if (error) throw error;
}

/**
 * Calls the server-side moderation Edge Function.
 * Moderation failure must never prevent a product from publishing.
 */
export async function moderateProductImage({
  productId,
  imageUrl,
}: {
  productId: string;
  imageUrl: string;
}) {
  try {
    const { error } = await supabase.functions.invoke(
      "moderate-product-image",
      {
        body: {
          productId,
          imageUrl,
        },
      },
    );

    if (error) return { ok: false, diagnostic: photoPublishDiagnostic("review", error) } as const;
    return { ok: true } as const;
  } catch (error) {
    return { ok: false, diagnostic: photoPublishDiagnostic("review", error) } as const;
  }
}
