import type { AnchorHTMLAttributes, ImgHTMLAttributes } from "react";
// Existing Studio components keep their props; native navigation refreshes authenticated data.
export function Link({
  href,
  prefetch: _prefetch,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean }) {
  void _prefetch;
  return <a href={href} {...props} />;
}
export function Image({
  fill,
  unoptimized: _unoptimized,
  priority: _priority,
  style,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & {
  fill?: boolean;
  unoptimized?: boolean;
  priority?: boolean;
}) {
  void _unoptimized;
  void _priority; // Private Studio assets must never pass through an unauthenticated optimiser.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={props.alt ?? ""}
      {...props}
      style={{
        ...(fill
          ? {
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "contain",
            }
          : {}),
        ...style,
      }}
    />
  );
}
export function useRouter() {
  return {
    refresh: () => window.location.reload(),
    push: (url: string) => window.location.assign(url),
  };
}
