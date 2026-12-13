import type { ReactNode } from "react";
import { AdminPage } from "./admin-page";
import { PageHeader } from "./page-header";

/** Standard admin module page: shell + header. `preview` marks pages still on sample data. */
export function ModulePage({ title, description, preview = false, actions, children }: { title: string; description?: string; preview?: boolean; actions?: ReactNode; children: ReactNode }) {
  return (
    <AdminPage title={title}>
      <PageHeader title={title} description={description} preview={preview} actions={actions} />
      {children}
    </AdminPage>
  );
}

/** Row of stat cards. */
export function Stats({ children }: { children: ReactNode }) {
  return <section aria-label="Summary" className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">{children}</section>;
}
