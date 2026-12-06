import { shallowRef } from "vue";
import type { UpdateNotice } from "../offline/updates";

/**
 * The notice for a new version, once the service worker has started and there
 * is one to watch: the page shows its banner from the moment this has a value.
 */
export const pendingUpdate = shallowRef<UpdateNotice>();
