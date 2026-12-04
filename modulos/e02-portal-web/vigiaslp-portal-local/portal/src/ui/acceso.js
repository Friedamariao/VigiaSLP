// Acceso para personal (moderación/administración) con la autenticación de E09.
import { h, useState, useEffect, Alerta, fechaLegible } from './comunes.js';
import { mensajeDeError } from '../api/adaptador.js';

export function Acceso({ cliente, sesion }) {
  const [s, setS] = useState(sesion.estado());
  const [usuario, setUsuario] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [msg, setMsg] = useState('');
  const [cargando, setCargando] = useState(false);
  useEffect(() => sesion.alCambiar(setS), [sesion]);

  if (s) {
    return h('div', null,
      h(Alerta, { tipo: 'ok', testid: 'sesion-activa' }, `Sesión iniciada como ${s.usuario} (rol: ${s.rol}).`),
      h('p', { className: 'hint' }, 'La sesión expira: ' + fechaLegible(new Date(s.expiraEn).toISOString())),
      h('button', { type: 'button', className: 'btn btn-plain', onClick: () => sesion.cerrar() }, 'Cerrar sesión'));
  }

  async function entrar(e) {
    e.preventDefault();
    setMsg('');
    setCargando(true);
    try {
      await sesion.iniciar(cliente, usuario.trim(), contrasena);
      setContrasena('');
    } catch (err) {
      setMsg(mensajeDeError(err));
    } finally {
      setCargando(false);
    }
  }

  return h('form', { onSubmit: entrar, style: { maxWidth: '420px' } },
    h('p', { style: { marginTop: 0, color: 'var(--ink2)' } }, 'Solo para moderación y administración. Para reportar no necesitas cuenta.'),
    h('label', { className: 'f', htmlFor: 'usuario' }, 'Usuario'),
    h('input', { id: 'usuario', type: 'text', autoComplete: 'username', 'data-testid': 'usuario', value: usuario,
      onChange: (e) => setUsuario(e.target.value), required: true }),
    h('label', { className: 'f', htmlFor: 'contrasena' }, 'Contraseña'),
    h('input', { id: 'contrasena', type: 'password', autoComplete: 'current-password', 'data-testid': 'contrasena', value: contrasena,
      onChange: (e) => setContrasena(e.target.value), required: true }),
    h('div', { className: 'wiz-nav' },
      h('button', { type: 'submit', className: 'btn btn-teal', 'data-testid': 'btn-entrar', disabled: cargando }, cargando ? 'Entrando…' : 'Entrar')),
    msg ? h(Alerta, { tipo: 'err', testid: 'error-login' }, msg) : null);
}
