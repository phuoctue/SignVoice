// Pure state of one avatar <img>: a load failure is a temporary state, never a verdict on the URL.
// The failure belongs to one src and is dropped when the src changes or the component mounts again.
export type AvatarImageState = { src: string; attempt: number; failed: boolean };

/** Waits before re-trying a failed image; after the last one only a new src, a new mount or "online" tries again. */
export const avatarRetryDelays = [1500, 5000, 15000] as const;

export const freshAvatarImage = (src: string): AvatarImageState => ({ src, attempt: 0, failed: false });

/** The state that applies to `src`: anything remembered about another src is discarded. */
export const forAvatarSrc = (state: AvatarImageState, src: string): AvatarImageState =>
  state.src === src ? state : freshAvatarImage(src);

export const avatarImageFailed = (state: AvatarImageState): AvatarImageState => ({ ...state, failed: true });

/** Milliseconds until the next try, or undefined when nothing is pending. */
export const avatarRetryDelay = (state: AvatarImageState): number | undefined =>
  state.failed ? avatarRetryDelays[state.attempt] : undefined;

/** A new attempt: the image is shown again and remounted (attempt is part of its key). */
export const avatarImageRetried = (state: AvatarImageState): AvatarImageState =>
  ({ ...state, attempt: state.attempt + 1, failed: false });

/** The network is back: the retry budget starts over. */
export const avatarImageOnline = (state: AvatarImageState): AvatarImageState =>
  state.failed ? { ...state, attempt: 0, failed: false } : state;
