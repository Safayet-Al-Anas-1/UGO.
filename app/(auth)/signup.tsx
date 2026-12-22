import React from "react";
import { Redirect } from "expo-router";

/**
 * The old card-based signup was replaced by the six-step email-first onboarding
 * flow (email -> code -> details -> student ID -> confirmed -> picture).
 * Keeping this route as a redirect means old links and shortcuts still work.
 */
export default function SignupRedirect() {
  return <Redirect href="/(onboarding)" />;
}
