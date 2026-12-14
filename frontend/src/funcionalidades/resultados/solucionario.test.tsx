import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { usarSesion } from '../../app/sesion';
import { ErrorApi } from '../../compartido/cliente-rest';
import { Solucionario } from './solucionario';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));

const solicitar = jest.fn();

beforeEach(() => {
  solicitar.mockReset();
  jest.mocked(usarSesion).mockReturnValue({ solicitar, sesion: null, vencida: false, aviso: '',
    salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn() });
});

it('muestra el nombre y la descarga sin consultar ni representar preguntas o claves', () => {
  render(<Solucionario simulacroId="simulacro-sintetico" nombreSimulacro="Simulacro Integral DEMO 01" esDemostracion />);

  expect(screen.getByText('Simulacro Integral DEMO 01')).toBeVisible();
  expect(screen.getByText(/DEMOSTRACIÓN · No corresponde a una evaluación real/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Descargar solucionario PDF' })).toBeVisible();
  expect(screen.getByText(/sujeta al cierre global y a la autorización del servidor/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /Consultar solucionario|Siguiente|Anterior/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/Pregunta \d+ de 100|Clave correcta:/)).not.toBeInTheDocument();
  expect(solicitar).not.toHaveBeenCalled();
});

it('descarga únicamente el PDF protegido del simulacro', async () => {
  const blob = new Blob(['%PDF-sintético'], { type: 'application/pdf' });
  solicitar.mockResolvedValue(blob);
  const previoCrear = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const previoRevocar = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  const crear = jest.fn().mockReturnValue('blob:solucionario');
  const revocar = jest.fn();
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: crear });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revocar });
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  try {
    render(<Solucionario simulacroId="simulacro-sintetico" nombreSimulacro="Simulacro sintético" />);
    fireEvent.click(screen.getByRole('button', { name: 'Descargar solucionario PDF' }));
    await screen.findByText(/sujeta al cierre global/);
    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(solicitar).toHaveBeenCalledWith(
      '/api/v1/resultados/simulacros/simulacro-sintetico/solucionario/pdf',
      { formato: 'archivo', mensajeConflictoSeguro: true, mensajeNoEncontradoSeguro: true },
    );
    expect(crear).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revocar).toHaveBeenCalledWith('blob:solucionario');
    expect(solicitar.mock.calls.every(([ruta]) => !String(ruta).endsWith('/solucionario'))).toBe(true);
  } finally {
    if (previoCrear) Object.defineProperty(URL, 'createObjectURL', previoCrear); else delete (URL as unknown as Record<string, unknown>).createObjectURL;
    if (previoRevocar) Object.defineProperty(URL, 'revokeObjectURL', previoRevocar); else delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
    click.mockRestore();
  }
});

it.each([
  [409, 'El solucionario estará disponible después del cierre global.'],
  [404, 'El recurso no está disponible.'],
])('muestra el rechazo del servidor (%i) sin exponer claves', async (status, mensaje) => {
  solicitar.mockRejectedValue(new ErrorApi(status, mensaje));
  render(<Solucionario simulacroId="simulacro-sintetico" nombreSimulacro="Simulacro sintético" />);
  fireEvent.click(screen.getByRole('button', { name: 'Descargar solucionario PDF' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
  expect(screen.queryByText(/Clave correcta:|Pregunta \d+ de 100/)).not.toBeInTheDocument();
});
