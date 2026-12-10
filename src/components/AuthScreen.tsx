"use client";

import { useRef, useState } from "react";
import { Camera, Eye, EyeOff, Loader2, X } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { createClient } from "@/lib/supabase/client";
import {
  isValidUsername,
  normalizeUsername,
  usernameToInternalEmail,
} from "@/lib/helpers";
import { LanguageToggle } from "./LanguageToggle";

interface AuthScreenProps {
  onAuthenticated: () => Promise<void>;
  onQueueSignupPhoto: (file: File | null) => void;
}

export function AuthScreen({
  onAuthenticated,
  onQueueSignupPhoto,
}: AuthScreenProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [apartmentNumber, setApartmentNumber] = useState("");
  const [bio, setBio] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const clearPhoto = () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUser = normalizeUsername(username);
    if (!isValidUsername(cleanUser)) {
      setError(t.auth.invalidUsername);
      return;
    }
    if (password.length < 6) {
      setError(t.auth.passwordTooShort);
      return;
    }

    const supabase = createClient();
    const internalEmail = usernameToInternalEmail(cleanUser);
    setLoading(true);

    try {
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: internalEmail,
          password,
        });
        if (signInError) {
          if (signInError.message.toLowerCase().includes("email not confirmed")) {
            setError(
              "Supabase 'Confirm email' is still enabled. Turn it OFF in Supabase → Authentication → Sign In / Providers → Email, then delete/confirm this user."
            );
          } else {
            setError(`${t.auth.invalidCredentials} (${signInError.message})`);
          }
          return;
        }
        await onAuthenticated();
        return;
      }

      // Sign-up flow
      if (!displayName.trim() || !apartmentNumber.trim()) {
        setError(t.common.errorGeneric);
        return;
      }

      const { data: available, error: availError } = await supabase.rpc(
        "check_username_available",
        { p_username: cleanUser }
      );
      if (availError) {
        setError(availError.message);
        return;
      }
      if (!available) {
        setError(t.auth.usernameTaken);
        return;
      }

      // Queue the optional photo in NomadApp BEFORE signUp so it survives
      // AuthScreen unmounting when Supabase's SIGNED_IN event fires.
      onQueueSignupPhoto(photoFile);

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: internalEmail,
        password,
        options: {
          data: {
            username: cleanUser,
            display_name: displayName.trim(),
            apartment_number: apartmentNumber.trim(),
            bio: bio.trim().slice(0, 240),
          },
        },
      });

      if (signUpError) {
        onQueueSignupPhoto(null);
        if (signUpError.message.toLowerCase().includes("already registered")) {
          setError(t.auth.usernameTaken);
        } else {
          setError(signUpError.message);
        }
        return;
      }

      if (signUpData.user && !signUpData.session) {
        onQueueSignupPhoto(null);
        setError(
          "Account was created, but Supabase 'Confirm email' is still ON so no session started. Turn OFF 'Confirm email' in Supabase → Authentication → Sign In / Providers → Email."
        );
        return;
      }

      await onAuthenticated();
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#C6CDD1] dark:bg-[#435A66] min-h-0">
      <header className="px-5 pb-4 safe-top shrink-0">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-4xl tracking-tight leading-none">
            <span className="text-[#435A66] dark:text-white">NOMAD</span>
            <span className="text-[#997F46]">NOW</span>
          </h1>
          <LanguageToggle variant="dark" />
        </div>
        <p className="mt-1.5 text-[#435A66]/80 dark:text-white/90 text-sm font-medium">
          {t.auth.subtitle}
        </p>
      </header>

      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] px-5 pt-6 pb-8 overflow-y-auto">
        <div className="flex rounded-full bg-[#D5DADF] dark:bg-[#2C3034] p-1 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
            }}
            className={`flex-1 py-2 rounded-full text-sm font-semibold transition-all cursor-pointer ${
              mode === "signin"
                ? "bg-[#435A66] text-white shadow-xs"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t.auth.signIn}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`flex-1 py-2 rounded-full text-sm font-semibold transition-all cursor-pointer ${
              mode === "signup"
                ? "bg-[#435A66] text-white shadow-xs"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t.auth.signUp}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Username */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-neutral-600 dark:text-neutral-400 mb-1">
              {t.auth.username}
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 font-semibold">
                @
              </span>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t.auth.usernamePlaceholder}
                className="w-full pl-8 pr-4 py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#32363B] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
              />
            </div>
            {mode === "signup" && (
              <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                {t.auth.usernameHint}
              </p>
            )}
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-neutral-600 dark:text-neutral-400 mb-1">
              {t.auth.password}
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                autoComplete={
                  mode === "signin" ? "current-password" : "new-password"
                }
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.auth.passwordPlaceholder}
                className="w-full pl-4 pr-11 py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#32363B] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 p-1 cursor-pointer"
                aria-label="Toggle password visibility"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {mode === "signup" && (
            <>
              {/* Display Name */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-neutral-600 dark:text-neutral-400 mb-1">
                  {t.auth.displayName}
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t.auth.displayNamePlaceholder}
                  className="w-full px-4 py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#32363B] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
                />
              </div>

              {/* Apartment Number (Private to Admin) */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-neutral-600 dark:text-neutral-400 mb-1">
                  {t.auth.apartmentNumber}
                </label>
                <input
                  type="text"
                  required
                  maxLength={30}
                  value={apartmentNumber}
                  onChange={(e) => setApartmentNumber(e.target.value)}
                  placeholder={t.auth.apartmentPlaceholder}
                  className="w-full px-4 py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#32363B] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
                />
                <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  {t.auth.apartmentHint}
                </p>
              </div>

              {/* Bio (Optional) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold uppercase tracking-wide text-neutral-600 dark:text-neutral-400">
                    {t.auth.bio}
                  </label>
                  <span className="text-[11px] text-neutral-400">
                    {bio.length}/240 · {t.common.optional}
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder={t.auth.bioPlaceholder}
                  className="w-full px-4 py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#32363B] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
                />
              </div>

              {/* Optional Photo */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-neutral-600 dark:text-neutral-400 mb-1.5">
                  {t.auth.photoOptional}
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
                <div className="flex items-center gap-3">
                  {photoPreview ? (
                    <div className="relative w-16 h-16 rounded-2xl overflow-hidden shrink-0 border border-neutral-200 dark:border-white/10">
                      <img
                        src={photoPreview}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={clearPhoto}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-16 h-16 rounded-2xl bg-[#D5DADF] dark:bg-[#32363B] border-2 border-dashed border-neutral-300 dark:border-white/15 flex items-center justify-center text-neutral-400 hover:border-[#435A66] dark:hover:border-[#8FB4C7] hover:text-[#435A66] dark:hover:text-[#8FB4C7] transition-colors shrink-0 cursor-pointer"
                    >
                      <Camera className="w-6 h-6" />
                    </button>
                  )}
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="font-semibold text-[#435A66] dark:text-[#8FB4C7] hover:underline cursor-pointer"
                    >
                      {photoPreview ? t.auth.photoChange : t.auth.photoPick}
                    </button>
                    <p className="mt-0.5 text-[11px]">{t.auth.photoSkipHint}</p>
                  </div>
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="p-3 rounded-2xl bg-[#A82337]/10 dark:bg-[#A82337]/20 text-[#A82337] dark:text-[#f07587] text-xs font-semibold">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-2xl bg-[#435A66] hover:bg-[#354852] disabled:opacity-60 text-white font-condensed text-xl font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading && <Loader2 className="w-5 h-5 animate-spin" />}
            {mode === "signin" ? t.auth.submitSignIn : t.auth.submitSignUp}
          </button>

          {mode === "signin" && (
            <p className="text-center text-xs text-neutral-500 dark:text-neutral-400 pt-1">
              {t.auth.forgotPasswordNote}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
