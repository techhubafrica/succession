"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { HqArt } from "@/components/workspace/console";
import { useWorkspace } from "@/components/workspace/state";
import { optimizeImageFileToDataUrl } from "@/lib/image-client";
import { can } from "@/lib/permissions";
import { saveOrgMediaAction } from "@/lib/suite-actions";

export function EditableOrgCoverFrame({
  className = "",
  imgClassName = "",
}: {
  className?: string;
  imgClassName?: string;
}) {
  const { setData, user, orgName, orgCover } = useWorkspace();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  const canEditCover =
    user.role === "institution_admin" ||
    user.role === "hr" ||
    can(user.role, "org.settings") ||
    can(user.role, "brand.edit");

  async function handleFileChange(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setSavedMsg("");
    try {
      const dataUrl = await optimizeImageFileToDataUrl(file, "cover");
      const res = await saveOrgMediaAction({ coverDataUrl: dataUrl });
      if (!res.ok) {
        setError(res.error || "Could not update image. Try PNG, JPEG, or WebP.");
      } else if (res.snapshot) {
        setData(res.snapshot);
        setSavedMsg("Organisation image updated.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process that image.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    if (busy) return;
    setBusy(true);
    setError("");
    setSavedMsg("");
    const res = await saveOrgMediaAction({ coverDataUrl: "" });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || "Could not reset image.");
    } else if (res.snapshot) {
      setData(res.snapshot);
      setSavedMsg("Image reset to default.");
    }
  }

  return (
    <div className="space-y-1.5">
      <div className={`org-cover-frame group relative overflow-hidden ${className}`}>
        {orgCover ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={orgCover}
            alt={`${orgName} headquarters`}
            className={`w-full object-cover ${imgClassName || "h-48"}`}
          />
        ) : (
          <HqArt label={`${orgName} headquarters`} />
        )}

        {canEditCover && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                void handleFileChange(file);
              }}
            />
            <div className="absolute bottom-2.5 right-2.5 z-10 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-[#094F2A]/90 px-3 py-1.5 text-xs font-bold text-white shadow-md backdrop-blur-md transition hover:bg-[#0E7A40]"
              >
                {busy ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
                {busy ? "Uploading…" : orgCover ? "Change Image" : "Upload Image"}
              </button>
              {orgCover && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReset()}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/25 bg-black/65 px-2.5 py-1.5 text-xs font-semibold text-white shadow-md backdrop-blur-md transition hover:bg-red-600/90"
                  title="Remove custom image"
                >
                  <Trash2 size={12} /> Remove
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {savedMsg && <p className="text-xs font-semibold text-[#0E7A40] dark:text-[#4ADE80]">{savedMsg}</p>}
      {error && <p className="text-xs font-semibold text-[var(--danger)]">{error}</p>}
    </div>
  );
}
