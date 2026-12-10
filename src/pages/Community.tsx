import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button, Card, Empty, Page, Skeleton } from "../components/UI";
import OptimizedImage from "../components/OptimizedImage";
import { api } from "../api";
import type { ContentItem } from "../types";
import { publicImageSrc, safeHttpUrl } from "../utils/publicContent";

export function Community() {
  const [items, setItems] = useState<ContentItem[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void api<ContentItem[]>("/content", { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted)
          setItems(value.filter((item) => item.status === "published"));
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e.message || "Could not load community updates.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [retry]);
  return (
    <Page title="Zawana community" eyebrow="Move together">
      <p className="mb-8 max-w-xl text-sm leading-7 text-zawana-500">
        Programs, events and stories from inside the arena.
      </p>
      {loading ? (
        <div
          className="grid gap-6 md:grid-cols-2"
          role="status"
          aria-label="Loading community updates"
        >
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-64" />
          ))}
        </div>
      ) : error ? (
        <div role="alert">
          <p className="mb-4 text-sm text-red-700">{error}</p>
          <Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </Button>
        </div>
      ) : items.length ? (
        <div className="grid gap-6 md:grid-cols-2">
          {items.map((item) => {
            const image = publicImageSrc(item.image),
              href = safeHttpUrl(item.googleFormLink);
            return (
              <Card key={item.id} className="overflow-hidden">
                {image && (
                  <OptimizedImage
                    src={image}
                    alt={item.title}
                    width={800}
                    height={600}
                    sizes="(min-width:768px) 40vw, 100vw"
                    className="aspect-[16/9] w-full object-cover"
                  />
                )}
                <div className="p-6">
                  <p className="text-[10px] font-semibold tracking-widest text-zawana-500">
                    ZAWANA COMMUNITY
                  </p>
                  <h2 className="mt-3 text-2xl font-semibold tracking-tight">
                    {item.title}
                  </h2>
                  <p className="mt-3 text-sm leading-7 text-zawana-500">
                    {item.description}
                  </p>
                  {href && (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-5 inline-flex min-h-11 items-center gap-8 border-b border-zawana-950 text-xs font-semibold"
                    >
                      Register now <ArrowUpRight size={16} />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Empty
          title="More to come."
          body="Published programs, events and community updates will appear here."
        />
      )}
    </Page>
  );
}
