const USERNAME_REGEX = /^[a-z0-9._]{3,24}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

export function isValidUsername(raw: string): boolean {
  return USERNAME_REGEX.test(normalizeUsername(raw));
}

/**
 * Maps a resident's username to a synthetic email for Supabase Auth
 * so residents only ever use username + password.
 */
export function usernameToInternalEmail(rawUsername: string): string {
  const clean = normalizeUsername(rawUsername);
  return `${clean}@nomad.internal`;
}

export function getInitials(displayName: string, username?: string): string {
  const source = (displayName || username || "N").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

/**
 * Deterministic pleasant placeholder gradient per user so cards without a
 * photo still look crisp and intentional.
 */
const PLACEHOLDER_GRADIENTS = [
  "from-[#2C4E63] via-[#3E6F8C] to-[#5F94B2]",
  "from-[#2F5249] via-[#3D7265] to-[#5A9A8B]",
  "from-[#4A3B5C] via-[#67527F] to-[#8C72A6]",
  "from-[#5B3A42] via-[#7E4F5B] to-[#A66E7C]",
  "from-[#3C4B5E] via-[#536882] to-[#748CA8]",
  "from-[#4D4A36] via-[#6F6A4D] to-[#948F6B]",
];

export function getPlaceholderGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % PLACEHOLDER_GRADIENTS.length;
  return PLACEHOLDER_GRADIENTS[index];
}

/**
 * Compresses an uploaded image client-side to a clean JPEG (max 900px) so
 * uploads are fast on mobile and stay well within Supabase's free storage tier.
 */
export async function compressImageFile(file: File, maxDim = 900): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas not supported"));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Failed to compress image"));
        },
        "image/jpeg",
        0.84
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Invalid image file"));
    };

    img.src = objectUrl;
  });
}

export function formatShortTime(iso: string, locale: "es" | "en"): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString(locale === "es" ? "es-MX" : "en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  }

  return date.toLocaleDateString(locale === "es" ? "es-MX" : "en-US", {
    month: "short",
    day: "numeric",
  });
}

export function formatEventDateTime(iso: string, locale: "es" | "en"): string {
  const date = new Date(iso);
  return date.toLocaleString(locale === "es" ? "es-MX" : "en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function isPastEvent(startsAtIso: string): boolean {
  // Consider an event "past" 2 hours after its start time
  const cutoffMs = new Date(startsAtIso).getTime() + 2 * 60 * 60 * 1000;
  return Date.now() > cutoffMs;
}
