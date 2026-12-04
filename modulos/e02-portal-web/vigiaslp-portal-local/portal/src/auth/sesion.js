// Sesión con la autenticación de E09 (JWT + roles).
// El portal ciudadano NO requiere sesión para reportar ni consultar: esto es para personal
// (moderador/administrador) y para funciones futuras (p. ej. reporte identificado).
//
// Decisión de privacidad: el token vive solo en memoria (no localStorage), así no queda en el
// equipo de la persona al cerrar la pestaña y no es legible por scripts persistentes.

export function crearSesion({ reloj = () => Date.now() } = {}) {
  let actual = null; // {token, rol, usuario, expiraEn(ms)}
  const oyentes = new Set();
  const avisar = () => oyentes.forEach((f) => f(estado()));

  function estado() {
    return vigente() ? { usuario: actual.usuario, rol: actual.rol, expiraEn: actual.expiraEn } : null;
  }
  function vigente() {
    // Margen de 10 s para no enviar un token a punto de expirar.
    return Boolean(actual && reloj() < actual.expiraEn - 10_000);
  }

  return {
    async iniciar(cliente, usuario, contrasena) {
      const r = await cliente.login(usuario, contrasena);
      actual = { token: r.access_token, rol: r.rol, usuario, expiraEn: reloj() + r.expires_in * 1000 };
      avisar();
      return estado();
    },
    cerrar() {
      actual = null;
      avisar();
    },
    /** Para crearClienteApi({obtenerToken}) */
    token: () => (vigente() ? actual.token : null),
    estado,
    tieneRol: (...roles) => vigente() && (roles.includes(actual.rol) || actual.rol === 'administrador'),
    alCambiar(fn) {
      oyentes.add(fn);
      return () => oyentes.delete(fn);
    },
  };
}
