import React from "react";

import { PageHeader } from "./PageHeader";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
  children?: React.ReactNode;
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({ rightSlot, ...header }) => <PageHeader {...header} right={rightSlot} />;
