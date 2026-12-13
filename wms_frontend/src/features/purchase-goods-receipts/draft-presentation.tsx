import { Button } from "@/components/ui/button";

export function DraftLoadError({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 px-4 py-5 text-sm text-red-700"
    >
      <p>{message}</p>
      {retry && (
        <Button variant="outline" size="sm" onClick={retry}>
          Thử lại
        </Button>
      )}
    </div>
  );
}
