"use client";

import { useState } from "react";
import {
  avatarAssetUrl,
  badgeAssetUrl,
  frameAssetUrl,
  type RewardLadderItem,
} from "./first-run-data";

export function FirstRunHeroArt({ step }: { step: number | "goal" | "camera" | "sign" | "roadmap" }) {
  if (step === 0 || step === "goal") {
    return (
      <svg
        className="first-run-hero-svg"
        viewBox="0 0 96 96"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="fr-target-ring" x1="12" y1="12" x2="84" y2="84" gradientUnits="userSpaceOnUse">
            <stop stopColor="#60A5FA" />
            <stop offset="1" stopColor="#2563EB" />
          </linearGradient>
          <linearGradient id="fr-target-core" x1="34" y1="34" x2="62" y2="62" gradientUnits="userSpaceOnUse">
            <stop stopColor="#5EEAD4" />
            <stop offset="1" stopColor="#2563EB" />
          </linearGradient>
          <linearGradient id="fr-dart" x1="56" y1="14" x2="82" y2="40" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FDE68A" />
            <stop offset="1" stopColor="#F59E0B" />
          </linearGradient>
        </defs>
        <circle cx="46" cy="50" r="34" stroke="url(#fr-target-ring)" strokeOpacity="0.28" strokeWidth="6" />
        <circle cx="46" cy="50" r="24" stroke="url(#fr-target-ring)" strokeOpacity="0.58" strokeWidth="5.5" />
        <circle cx="46" cy="50" r="14" fill="url(#fr-target-core)" fillOpacity="0.22" stroke="url(#fr-target-core)" strokeWidth="4" />
        <circle cx="46" cy="50" r="5" fill="#3B82F6" />
        <path d="M47 49L74 22" stroke="url(#fr-dart)" strokeWidth="4.2" strokeLinecap="round" />
        <path d="M74 22L72 12L80 16L84 24L74 22Z" fill="url(#fr-dart)" />
        <circle cx="20" cy="24" r="3" fill="#60A5FA" fillOpacity="0.7" />
        <path d="M76 66L78 70L82 72L78 74L76 78L74 74L70 72L74 70L76 66Z" fill="#5EEAD4" />
      </svg>
    );
  }
  if (step === 1 || step === "camera") {
    return (
      <svg
        className="first-run-hero-svg"
        viewBox="0 0 96 96"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="fr-hand-fill" x1="28" y1="22" x2="68" y2="76" gradientUnits="userSpaceOnUse">
            <stop stopColor="#5EEAD4" />
            <stop offset="1" stopColor="#3B82F6" />
          </linearGradient>
          <linearGradient id="fr-frame-stroke" x1="12" y1="12" x2="84" y2="84" gradientUnits="userSpaceOnUse">
            <stop stopColor="#5EEAD4" />
            <stop offset="1" stopColor="#60A5FA" />
          </linearGradient>
        </defs>
        <path d="M14 30V20C14 16.686 16.686 14 20 14H30" stroke="url(#fr-frame-stroke)" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M66 14H76C79.314 14 82 16.686 82 20V30" stroke="url(#fr-frame-stroke)" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M82 66V76C82 79.314 79.314 82 76 82H66" stroke="url(#fr-frame-stroke)" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M30 82H20C16.686 82 14 79.314 14 76V66" stroke="url(#fr-frame-stroke)" strokeWidth="3.5" strokeLinecap="round" />
        <path
          d="M36 53V31C36 28.8 37.8 27 40 27C42.2 27 44 28.8 44 31V44M44 44V26C44 23.8 45.8 22 48 22C50.2 22 52 23.8 52 26V44M52 44V29C52 26.8 53.8 25 56 25C58.2 25 60 26.8 60 29V46M60 46V35C60 32.8 61.8 31 64 31C66.2 31 68 32.8 68 35V55C68 65.5 59.5 74 49 74H47C37.5 74 30 66.8 28.4 57.5L26.5 47.5C26 45 27.6 42.6 30.1 42.2C32.6 41.8 34.9 43.4 35.4 45.9L36 53Z"
          fill="url(#fr-hand-fill)"
          fillOpacity="0.2"
          stroke="url(#fr-hand-fill)"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M21 39C18.8 43.2 18.8 48.8 21 53" stroke="#5EEAD4" strokeWidth="2.8" strokeLinecap="round" strokeOpacity="0.75" />
        <path d="M74 38C76.4 42.5 76.4 48.5 74 53" stroke="#60A5FA" strokeWidth="2.8" strokeLinecap="round" strokeOpacity="0.75" />
      </svg>
    );
  }
  if (step === 2 || step === "sign") {
    return (
      <svg
        className="first-run-hero-svg"
        viewBox="0 0 96 96"
        fill="none"
        aria-hidden="true"
      >
        <rect x="12" y="16" width="52" height="44" rx="10" fill="var(--ui-primary)" fillOpacity="0.14" stroke="var(--ui-primary)" strokeWidth="3" />
        <circle cx="38" cy="31" r="6.5" stroke="var(--ui-primary)" strokeWidth="2.6" />
        <path d="M25 52c2-9 7-13 13-13s11 4 13 13" stroke="var(--ui-primary)" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="46" y="46" width="38" height="34" rx="9" fill="var(--ui-card)" stroke="var(--ui-primary)" strokeWidth="2.8" />
        <path d="M55 58h20M55 67h13" stroke="var(--ui-primary)" strokeWidth="3" strokeLinecap="round" />
        <path d="M75 24a12 12 0 0 1 0 16M81 19a19 19 0 0 1 0 26" stroke="var(--ui-primary)" strokeWidth="2.8" strokeLinecap="round" strokeOpacity="0.78" />
      </svg>
    );
  }
  return (
    <svg
      className="first-run-hero-svg"
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="fr-trophy-cup" x1="28" y1="18" x2="68" y2="62" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FDE68A" />
          <stop offset="0.55" stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="fr-trophy-base" x1="34" y1="68" x2="62" y2="82" gradientUnits="userSpaceOnUse">
          <stop stopColor="#93C5FD" />
          <stop offset="1" stopColor="#3B82F6" />
        </linearGradient>
      </defs>
      <circle cx="48" cy="46" r="34" fill="#F59E0B" fillOpacity="0.12" />
      <path d="M31 24H65V40C65 49.4 57.4 57 48 57C38.6 57 31 49.4 31 40V24Z" fill="url(#fr-trophy-cup)" fillOpacity="0.24" stroke="url(#fr-trophy-cup)" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M31 29H22C22 38 25.5 44 32 45" stroke="url(#fr-trophy-cup)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M65 29H74C74 38 70.5 44 64 45" stroke="url(#fr-trophy-cup)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M48 57V68" stroke="url(#fr-trophy-cup)" strokeWidth="4" strokeLinecap="round" />
      <rect x="34" y="68" width="28" height="9" rx="4.5" fill="url(#fr-trophy-base)" fillOpacity="0.3" stroke="url(#fr-trophy-base)" strokeWidth="3" />
      <path d="M48 31L50.4 36.2L56 36.8L51.8 40.6L53 46L48 43.2L43 46L44.2 40.6L40 36.8L45.6 36.2L48 31Z" fill="#FBBF24" />
      <path d="M21 18L22.5 21.5L26 23L22.5 24.5L21 28L19.5 24.5L16 23L19.5 21.5L21 18Z" fill="#FDE68A" />
      <path d="M77 16L78.5 19.5L82 21L78.5 22.5L77 26L75.5 22.5L72 21L75.5 19.5L77 16Z" fill="#93C5FD" />
    </svg>
  );
}

function FallbackBadgeEmblem({ item }: { item: RewardLadderItem }) {
  const palette =
    item.tier === "LEGEND"
      ? { a: "#FDE68A", b: "#A855F7" }
      : item.tier === "EPIC"
        ? { a: "#67E8F9", b: "#3B82F6" }
        : item.tier === "RARE"
          ? { a: "#FCD34D", b: "#EA580C" }
          : { a: "#5EEAD4", b: "#2563EB" };
  const gid = `fr-badge-${item.days}`;
  return (
    <svg className="first-run-reward-fallback" viewBox="0 0 44 44" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="6" y1="6" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor={palette.a} />
          <stop offset="1" stopColor={palette.b} />
        </linearGradient>
      </defs>
      <path
        d="M22 4L36 10V21.5C36 30.2 29.8 37.3 22 40C14.2 37.3 8 30.2 8 21.5V10L22 4Z"
        fill={`url(#${gid})`}
        fillOpacity="0.2"
        stroke={`url(#${gid})`}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M22 13L24.5 18.2L30 18.9L25.9 22.7L27 28.2L22 25.4L17 28.2L18.1 22.7L14 18.9L19.5 18.2L22 13Z"
        fill={`url(#${gid})`}
      />
    </svg>
  );
}

export function RewardLadderArt({ item }: { item: RewardLadderItem }) {
  const [badgeFailed, setBadgeFailed] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  if (item.artKind === "badge") {
    return (
      <span className="first-run-reward-art" data-tier={item.tier} aria-hidden="true">
        {badgeFailed ? (
          <FallbackBadgeEmblem item={item} />
        ) : (
          // biome-ignore lint/performance/noImgElement: Static reward SVG from /rewards/badges/ with safe vector fallback.
          <img
            src={badgeAssetUrl(item.badgeIcon)}
            alt=""
            width={40}
            height={40}
            className="first-run-reward-badge-img"
            onError={() => setBadgeFailed(true)}
          />
        )}
      </span>
    );
  }

  return (
    <span
      className={`first-run-reward-art is-framed${frameFailed ? " is-ring-fallback" : ""}`}
      data-tier={item.tier}
      data-frame={item.frameStyle}
      aria-hidden="true"
    >
      <span className="first-run-reward-avatar-core">
        {avatarFailed ? (
          <FallbackBadgeEmblem item={item} />
        ) : (
          // biome-ignore lint/performance/noImgElement: Static bundled avatar SVG from /avatars/ with safe vector fallback.
          <img
            src={avatarAssetUrl(item.avatarKey)}
            alt=""
            width={30}
            height={30}
            className="first-run-reward-avatar-img"
            onError={() => setAvatarFailed(true)}
          />
        )}
      </span>
      {!frameFailed && (
        // biome-ignore lint/performance/noImgElement: Static transparent overlay ring from /rewards/frames/ sized to full wrapper without clipping.
        <img
          src={frameAssetUrl(item.frameStyle)}
          alt=""
          width={44}
          height={44}
          className="first-run-reward-frame-overlay"
          onError={() => setFrameFailed(true)}
        />
      )}
    </span>
  );
}
