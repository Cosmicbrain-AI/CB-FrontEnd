import SuperTokens from "supertokens-node";
import EmailPassword from "supertokens-node/recipe/emailpassword";
import Session from "supertokens-node/recipe/session";
import Dashboard from "supertokens-node/recipe/dashboard";
import UserRoles from "supertokens-node/recipe/userroles";

type RequiredEnv = {
  SUPERTOKENS_CONNECTION_URI: string;
  SUPERTOKENS_API_KEY?: string;
  APP_NAME: string;
  API_DOMAIN: string;
  WEBSITE_DOMAIN: string;
};

function getEnv(): RequiredEnv {
  const { SUPERTOKENS_CONNECTION_URI, SUPERTOKENS_API_KEY } = process.env;
  const APP_NAME = process.env.APP_NAME ?? "CosmicBrain";
  const API_DOMAIN = process.env.API_DOMAIN ?? "http://localhost:5000";
  const WEBSITE_DOMAIN = process.env.WEBSITE_DOMAIN ?? "http://localhost:5000";

  if (!SUPERTOKENS_CONNECTION_URI) {
    throw new Error("SUPERTOKENS_CONNECTION_URI is not set");
  }

  return {
    SUPERTOKENS_CONNECTION_URI,
    SUPERTOKENS_API_KEY,
    APP_NAME,
    API_DOMAIN,
    WEBSITE_DOMAIN,
  };
}

let initialized = false;

export function isSuperTokensEnabled() {
  // Unit tests should not require SuperTokens Core to be running.
  // Dev auth bypass explicitly disables SuperTokens so local UI can work without sessions.
  if (process.env.DEV_AUTH_BYPASS === "true") return false;
  return Boolean(process.env.SUPERTOKENS_CONNECTION_URI) && process.env.NODE_ENV !== "test";
}

export function ensureSuperTokensInit() {
  if (initialized) return;

  if (!isSuperTokensEnabled()) {
    return;
  }

  const env = getEnv();

  SuperTokens.init({
    framework: "express",
    supertokens: {
      connectionURI: env.SUPERTOKENS_CONNECTION_URI,
      apiKey: env.SUPERTOKENS_API_KEY,
    },
    appInfo: {
      appName: env.APP_NAME,
      apiDomain: env.API_DOMAIN,
      websiteDomain: env.WEBSITE_DOMAIN,
      apiBasePath: "/auth",
      websiteBasePath: "/auth",
    },
    recipeList: [
      EmailPassword.init(),
      // NOTE: In production we want CSRF protection when using cookies.
      // For local E2E tests we sometimes disable it to avoid wiring the anti-csrf header dance.
      Session.init({
        antiCsrf: process.env.SUPERTOKENS_DISABLE_ANTI_CSRF === "true" ? "NONE" : undefined,
      }),
      UserRoles.init(),
      // Optional in dev; provides a UI for inspecting users/sessions.
      // Never enable in production with default credentials.
      ...(process.env.NODE_ENV !== "production" && process.env.SUPERTOKENS_DASHBOARD !== "false"
        ? [
            Dashboard.init({
              // `admins` is a list of allowed admin emails.
              // Auth mode defaults to email-password; alternatively set `apiKey`.
              admins: [process.env.SUPERTOKENS_DASHBOARD_ADMIN_EMAIL ?? "admin@example.com"],
              apiKey: process.env.SUPERTOKENS_DASHBOARD_API_KEY,
            }),
          ]
        : []),
    ],
  });

  initialized = true;
}
