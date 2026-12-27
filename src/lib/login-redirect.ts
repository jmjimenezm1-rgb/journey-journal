/**
 * Destinos privados a los que se puede volver tras el login desde el menú
 * «Inicio» de la portada. Lista blanca cerrada: cualquier otro valor del
 * parámetro `redirect` se ignora y se va al inicio privado por defecto,
 * para que nunca se pueda redirigir fuera de la aplicación.
 */
export const LOGIN_REDIRECT_DESTINATIONS = ["/dashboard", "/admin", "/profile"] as const;

export type LoginRedirectDestination = (typeof LOGIN_REDIRECT_DESTINATIONS)[number];

export function safeLoginRedirect(
  value: string | null | undefined,
): LoginRedirectDestination | null {
  return (LOGIN_REDIRECT_DESTINATIONS as readonly string[]).includes(value ?? "")
    ? (value as LoginRedirectDestination)
    : null;
}

/** Opciones de navegación de TanStack Router para cada destino privado. */
export function loginRedirectNavigateOptions(destination: LoginRedirectDestination) {
  switch (destination) {
    case "/admin":
      return { to: "/admin" as const, replace: true };
    case "/profile":
      return { to: "/profile" as const, replace: true, search: { open: false } };
    case "/dashboard":
    default:
      return {
        to: "/dashboard" as const,
        replace: true,
        search: { start: false, allowEmpty: false },
      };
  }
}

const STORAGE_KEY = "travesias-login-redirect";

/** Guarda el destino antes de salir a Google y lo recupera al volver. */
export function rememberLoginRedirect(destination: LoginRedirectDestination | null) {
  try {
    if (destination) sessionStorage.setItem(STORAGE_KEY, destination);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sin almacenamiento disponible, el parámetro de la URL sigue funcionando.
  }
}

export function takeRememberedLoginRedirect(): LoginRedirectDestination | null {
  try {
    const value = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return safeLoginRedirect(value);
  } catch {
    return null;
  }
}
