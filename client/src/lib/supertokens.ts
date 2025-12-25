import SuperTokens from "supertokens-auth-react";
import Session from "supertokens-auth-react/recipe/session";
import EmailPassword from "supertokens-auth-react/recipe/emailpassword";

// Client-only init.
// We keep this tiny: Phase I needs working sign-in + sessions.
let initCalled = false;

export function ensureSuperTokensWebInit() {
  // `supertokens-auth-react` does not expose an `isInitCalled` method.
  // So we guard via a module-level flag.
  if (initCalled) return;
  initCalled = true;

  SuperTokens.init({
    appInfo: {
      appName: import.meta.env.VITE_APP_NAME ?? "CosmicBrain",
      apiDomain: import.meta.env.VITE_API_DOMAIN ?? window.location.origin,
      websiteDomain: import.meta.env.VITE_WEBSITE_DOMAIN ?? window.location.origin,
      apiBasePath: "/auth",
      websiteBasePath: "/auth",
    },
    recipeList: [EmailPassword.init(), Session.init()],
  });
}
