import type { EnvId } from "../game/data/environments";

/** Flat vector postcard for each region. */
export function Preview({ env, className }: { env: EnvId; className?: string }) {
  const sky = { kathmandu: "#c9b79c", prithvi: "#8fb3c9", himalaya: "#7d9cbc", terai: "#e8d9a8" }[env];
  const ground = { kathmandu: "#7d7266", prithvi: "#4f6d39", himalaya: "#dde3e8", terai: "#8a9a48" }[env];
  return (
    <svg viewBox="0 0 320 150" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <rect width="320" height="150" fill={sky} />
      <path d="M0 80 45 38l20 20 45-46 38 42 22-18 42 40 34-36 30 30 44-28v68H0z" fill="#5d7491" />
      <path d="m110 12 18 20-10-3-6 8-8-9-12 8zM45 38l12 12-9-2-5 5-7-6zm201-2 14 15-9-2-6 6-7-8z" fill="#f2f1ea" />
      {env === "terai" ? (
        <path d="M0 82h320v68H0z" fill={ground} />
      ) : (
        <path d="M0 74c40-12 70 6 100 16s60 2 70 4 60-30 150-22v78H0z" fill={ground} />
      )}
      {env === "terai" && (
        <g fill="#e3bf2e"><path d="M0 100h110l-60 50H0zM230 96h90v30z" /></g>
      )}
      {env === "prithvi" && <path d="M320 98c-50 8-70 28-60 52h60z" fill="#4f8a9a" />}
      {env === "kathmandu" && (
        <g>
          <path d="M12 112V66h30v46zM48 112V76h26v36zM252 112V70h28v42zM286 112V82h34v30z" fill="#9d5038" />
          <path d="M4 66 27 52l23 14zm242 4 20-13 20 13z" fill="#4b2e22" />
          <path d="M19 76h6v8h-6zm12 0h6v8h-6zM258 82h6v8h-6zm11 0h6v8h-6z" fill="#e8c98a" />
          <path d="m196 90 20-12 20 12zm5-12 15-11 15 11zm6-11 9-10 9 10z" fill="#5e2c22" />
          <path d="M204 90h24v12h-24z" fill="#8f4330" />
        </g>
      )}
      {env === "himalaya" && (
        <path d="m34 112 14-34 14 34zm22 6 11-28 11 28zm190-8 15-38 15 38zm28 8 11-28 11 28z" fill="#2a4a3c" />
      )}
      <path d="M148 86h16l96 64H62z" fill="#3f4043" />
      <path d="m155 90 2 0 1 8h-4zm0 16h4l2 14h-8zm-1 24h7l2 20h-11z" fill="#f2ecdd" />
      <path d="m196 114 14 1 5 12h-24z" fill="#d9822b" />
      <path d="m199 108 9 1 3 7h-15z" fill="#22303a" />
    </svg>
  );
}
