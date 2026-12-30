import Image, { ImageProps } from "next/image";

const size: Partial<ImageProps> = {
  width: 1200,
  height: 1200,
  loading: "eager",
  sizes: "(min-width: 1280px) 400px, (min-width: 640px) 300px, 200px",
};

export default function HomeLogo() {
  return (
    <div className="mt-8 h-auto w-[200px] sm:w-[300px] lg:mt-0 xl:w-[400px]">
      <Image
        {...size}
        src="/logo-light.png"
        alt="Songscribe Logo - Light Mode"
        className="block h-auto w-full dark:hidden"
      />
      <Image
        {...size}
        src="/logo-dark.png"
        alt="Songscribe Logo - Dark Mode"
        className="hidden h-auto w-full dark:block"
      />
    </div>
  );
}
