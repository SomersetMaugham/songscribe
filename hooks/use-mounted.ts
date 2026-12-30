import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** 서버에서 그린 화면과 맞춘 뒤, 브라우저에서만 true가 된다. */
export const useMounted = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
