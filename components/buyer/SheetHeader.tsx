import React from "react";

import { PageHeader } from "../shared/PageHeader";

export { GREEN, LINE, MINT } from "../shared/PageHeader";

/** The buyer's header on a white page, for screens that keep clear of the clock and battery themselves. */
export function SheetHeader({ title, left, right, children }: { title: string; left?: React.ReactNode; right?: React.ReactNode; children?: React.ReactNode }) {
  return <PageHeader title={title} left={left} right={right} page="#FFFFFF" safe={false}>{children}</PageHeader>;
}
