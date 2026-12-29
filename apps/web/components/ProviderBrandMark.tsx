export function ProviderBrandMark({
  provider,
  className,
}: {
  provider: "tesla" | "enbw";
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={provider === "tesla" ? "Tesla" : "EnBW"}
      className={`inline-flex shrink-0 items-center justify-center ${className ?? ""}`}
    >
      {provider === "tesla" ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 48 36"
          className="h-5 w-7"
          fill="#e82127"
        >
          <path d="M4 4.5C9.2 1.6 16.3 0 24 0s14.8 1.6 20 4.5l-3 5.2c-4.2-2-9.9-3.1-17-3.1S11.2 7.7 7 9.7L4 4.5Z" />
          <path d="M16.2 11.6h15.6l-1.4 4.3h-4.1l-1 16.1c-.1 2.2-2.1 3.8-3.8 3.8s-3.7-1.6-3.8-3.8l-1-16.1h-4.1l-1.4-4.3Z" />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 34 24"
          className="h-5 w-7"
        >
          <path d="M1 3h6l6 9-6 9H1l6-9-6-9Z" fill="#00a5df" />
          <path d="M11 3h6l6 9-6 9h-6l6-9-6-9Z" fill="#0072a8" />
          <path d="M21 3h6l6 9-6 9h-6l6-9-6-9Z" fill="#003b70" />
        </svg>
      )}
    </span>
  );
}
