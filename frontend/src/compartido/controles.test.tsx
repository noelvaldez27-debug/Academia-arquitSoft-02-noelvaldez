import '@testing-library/jest-dom';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CampoPassword, Ventana } from './controles';

it('mantiene la contraseña oculta inicialmente y permite alternar el ojo con teclado', async () => {
  const usuario = userEvent.setup();
  render(<CampoPassword id="clave" name="clave" etiqueta="Contraseña" required />);
  const campo = screen.getByLabelText('Contraseña');
  const boton = screen.getByRole('button', { name: 'Mostrar contraseña: Contraseña' });
  expect(campo).toHaveAttribute('type', 'password');
  expect(boton).toHaveAttribute('aria-pressed', 'false');

  await usuario.tab();
  await usuario.tab();
  expect(boton).toHaveFocus();
  await usuario.keyboard(' ');
  expect(campo).toHaveAttribute('type', 'text');
  expect(screen.getByRole('button', { name: 'Ocultar contraseña: Contraseña' })).toHaveAttribute('aria-pressed', 'true');
  await usuario.keyboard('{Enter}');
  expect(campo).toHaveAttribute('type', 'password');
});

it('devuelve el foco al control que abrió la ventana al cerrarla', async () => {
  const showModal = jest.spyOn(HTMLDialogElement.prototype, 'showModal')
    .mockImplementation(function (this: HTMLDialogElement) { this.setAttribute('open', ''); });
  const close = jest.spyOn(HTMLDialogElement.prototype, 'close')
    .mockImplementation(function (this: HTMLDialogElement) { this.removeAttribute('open'); });
  function VentanaPrueba() {
    const [abierta, cambiarAbierta] = useState(false);
    return <><button onClick={() => cambiarAbierta(true)}>Abrir diálogo</button>
      <Ventana abierta={abierta} titulo="Diálogo de prueba" cerrar={() => cambiarAbierta(false)}>
        <button>Acción</button>
      </Ventana></>;
  }

  const usuario = userEvent.setup();
  render(<VentanaPrueba />);
  const abrir = screen.getByRole('button', { name: 'Abrir diálogo' });
  await usuario.click(abrir);
  await usuario.click(screen.getByRole('button', { name: 'Cerrar Diálogo de prueba' }));
  expect(abrir).toHaveFocus();

  showModal.mockRestore();
  close.mockRestore();
});
