import React from "react";
import { Redirect } from "expo-router";

/** Old links land on the real account page, which reads the plan from the server. */
export default function GrowthPlanScreen() {
  return <Redirect href={"/(vendor)/subscription-plans" as never} />;
}
