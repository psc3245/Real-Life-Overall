import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router";
import { ErrorNote } from "../onboarding/ErrorNote";
import { LINK_ERRORS } from "./link-errors";

/** The iOS app's sign-in screen; `confirmed` differs each time so an open app notices it. */
const appLink = (confirmed: boolean) =>
  `rlo://sign-in${confirmed ? `?confirmed=${Date.now()}` : ""}`;
const onIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/**
 * Where the confirmation link lands for accounts made in the iOS app (DESIGN.md §8.5): it opens
 * the app to sign in. Some mail apps block that until a tap, so there's a button too.
 */
export function ConfirmedPage() {
  const [params] = useSearchParams();
  const error = params.get("error");
  const opened = useRef(false);

  useEffect(() => {
    if (error || opened.current || !onIos()) return;
    opened.current = true;
    window.location.assign(appLink(true));
  }, [error]);

  return (
    <div className="mx-auto max-w-sm space-y-6 pt-10">
      <h1 className="font-display text-4xl font-bold uppercase">
        {error ? "Link didn't work" : "Email confirmed"}
      </h1>
      {error ? (
        <ErrorNote error={new Error(LINK_ERRORS[error] ?? LINK_ERRORS.INVALID_TOKEN)} />
      ) : (
        <p className="text-court-300">
          {onIos()
            ? "Open the app and sign in with your email and password."
            : "Open the app on your phone and sign in with your email and password."}
        </p>
      )}
      {onIos() && (
        <a
          href={appLink(!error)}
          className="block rounded-lg bg-neon px-6 py-3 text-center font-display uppercase tracking-wider text-court-950"
        >
          Open the app
        </a>
      )}
      <Link to="/signin" className="block text-center text-sm text-neon hover:underline">
        Continue on the website
      </Link>
    </div>
  );
}
