import { createPublicDictionaryClient } from "@signvoice/api-client";

export function publicDictionary() {
  return createPublicDictionaryClient(process.env.API_INTERNAL_ORIGIN ?? "");
}
