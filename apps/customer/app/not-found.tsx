import Link from "next/link";
import { EmptyState, buttonClasses } from "@fixnear/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <EmptyState title="Page not found" description="The technician or page you're looking for doesn't exist." action={<Link href="/" className={buttonClasses()}>Back to map</Link>} />
    </main>
  );
}
