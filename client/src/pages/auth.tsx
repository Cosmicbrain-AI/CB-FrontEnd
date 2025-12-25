import { AuthPage } from "supertokens-auth-react/ui";
import { EmailPasswordPreBuiltUI } from "supertokens-auth-react/recipe/emailpassword/prebuiltui";

export default function AuthPageRoute() {
  // SuperTokens handles all subroutes under /auth (signin, signup, reset-password, etc)
  // The AuthPage component reads the current URL from window.location.
  return <AuthPage preBuiltUIList={[EmailPasswordPreBuiltUI]} />;
}

