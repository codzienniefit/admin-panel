import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { ErrorScreen } from "./ErrorScreen";

/**
 * The error screen of every route. Trying again also loads again what the
 * route needs before it renders: drawing it once more would only show the
 * same failure.
 */
export function RouteError({ error }: ErrorComponentProps) {
	const router = useRouter();
	return <ErrorScreen error={error} onRetry={() => void router.invalidate()} />;
}
