"use client";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { fitWithin } from "../../lib/admin-fields.mjs";
import type { ActionState } from "./action-form";

const LONGEST_SIDE = 1200;
const MAX_BYTES = 2 * 1024 * 1024;

function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));
}

/**
 * Shrinks a phone photo before upload: at most 1200 px on the longer side, WebP where the
 * browser can make it (JPEG otherwise), usually 100–300 KB. Keeps uploads quick on mobile
 * data and the guest menu light.
 */
async function shrink(file: File, longestSide = LONGEST_SIDE, transparent = false): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This photo couldn't be read. Please choose a JPEG or PNG photo.");
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, longestSide);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  // Logos keep a transparent background: WebP or PNG. Photos: WebP, else JPEG.
  const formats = transparent
    ? [["image/webp", 0.9], ["image/png", 1]] as const
    : [["image/webp", 0.82], ["image/jpeg", 0.85], ["image/jpeg", 0.7]] as const;
  for (const [type, quality] of formats) {
    const blob = await encode(canvas, type, quality);
    // Some browsers quietly return PNG when they can't make WebP; try the next format then.
    if (blob && blob.type === type && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("This photo is too large even after resizing. Please choose another.");
}

export function PhotoField({ action, dishName, currentUrl, currentAlt, logo = false }: {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  dishName: string; currentUrl: string; currentAlt: string;
  /** A venue logo: smaller, keeps transparency, no description field. */
  logo?: boolean;
}) {
  const [state, run, pending] = useActionState(action, null);
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState("");
  const [preview, setPreview] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (state?.ok) { form.current?.reset(); setPreview(""); }
  }, [state]);

  const busy = preparing || pending;
  const error = problem || state?.error;
  const shown = preview || currentUrl;
  return (
    <form ref={form} className="admin-photo" aria-busy={busy || undefined}
      onSubmit={async event => {
        event.preventDefault();
        setProblem("");
        const data = new FormData(event.currentTarget);
        const file = data.get("photo");
        if (!(file instanceof File) || file.size === 0) {
          // Without a new file, an existing photo's description can still be saved.
          if (!currentUrl || logo) { setProblem(logo ? "Please choose a logo." : "Please choose a photo."); return; }
          data.delete("photo");
          startTransition(() => run(data));
          return;
        }
        setPreparing(true);
        try {
          const blob = await shrink(file, logo ? 600 : LONGEST_SIDE, logo);
          data.set("photo", blob, blob.type === "image/webp" ? "photo.webp" : blob.type === "image/png" ? "photo.png" : "photo.jpg");
          startTransition(() => run(data));
        } catch (reason) {
          setProblem(reason instanceof Error ? reason.message : "This photo couldn't be prepared.");
        } finally {
          setPreparing(false);
        }
      }}>
      <div className="admin-photo-frame">
        {shown ? <img src={shown} alt={preview ? `New ${logo ? "logo" : "photo"} for ${dishName}` : currentAlt || dishName} style={logo ? { objectFit: "contain" } : undefined} /> : <span>{logo ? "No logo yet" : "No photo yet"}</span>}
      </div>
      <div className="admin-photo-controls">
        <label className="admin-field">{logo ? (currentUrl ? "Replace logo" : "Add a logo") : currentUrl ? "Replace photo" : "Add a photo"}
          <small>{logo ? "A square image with a plain or transparent background works best." : "A clear, well-lit photo works best."} It is resized on your phone before upload.</small>
          <input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/*"
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              setProblem("");
              setPreview(file ? URL.createObjectURL(file) : "");
            }} />
        </label>
        {!logo && <label className="admin-field">Photo description <small>For people using screen readers, for example "Paneer tikka with mint chutney"</small>
          <input name="image_alt" defaultValue={currentAlt} maxLength={160} />
        </label>}
        <button type="submit" className="admin-button" disabled={busy}>{preparing ? "Resizing…" : pending ? "Uploading…" : logo ? "Save logo" : currentUrl ? "Save" : "Save photo"}</button>
        <p className={"admin-message" + (error ? " is-error" : "")} role={error ? "alert" : "status"} aria-live="polite">
          {error || state?.ok || ""}
        </p>
      </div>
    </form>
  );
}
