"use client";

import Lenis from "lenis";
import { useEffect } from "react";
import CustomScrollbar from "./CustomScrollbar";

export default function SmoothScroll({
  children,
}: {
  children: React.ReactNode;
}) {
  useEffect(() => {
    const lenis = new Lenis({
      duration: 1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // https://www.desmos.com/calculator/brs54l4xou
      orientation: "vertical",
      gestureOrientation: "vertical",
      smoothWheel: true,
      touchMultiplier: 2,
      autoRaf: true,
    });

    return () => lenis.destroy();
  }, []);

  return (
    <>
      {children}
      <CustomScrollbar />
    </>
  );
}
