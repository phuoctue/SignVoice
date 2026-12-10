import type vi from "../vi/errors";
const errors = {
  generic: "Unable to complete the request. Please try again.",
  offline: "No network connection. Check your network and select Try again.",
  busy: "The server is busy. Please try again in a few minutes.",
  expired: "Your session has expired. Please sign in again.",
  forbidden: "You do not have permission to do this.",
  guestRestricted: "Please sign in with a personal account to do this.",
  deletionPending: "Your account is pending permanent deletion. You can view your data or cancel the request in Privacy settings.",
  validation: "Please check the information you entered.",
  notFound: "The requested data was not found.",
  password: "Your current password is incorrect.",
  emailExists: "This email is already in use.",
  reauth: "Please sign in again to confirm this action.",
  rateLimit: "Too many requests. Please wait and try again.",
} satisfies Record<keyof typeof vi, string>;
export default errors;
