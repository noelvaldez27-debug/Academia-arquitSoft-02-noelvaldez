import { useState } from 'react';
import { usarSesion } from '../../app/sesion';
import { Boton, Estado } from '../../compartido/controles';
import { textoFallo } from '../banco-preguntas/lecturas';

/** La autorización y el cierre global se validan al solicitar el PDF en el servidor. */
export function Solucionario({ simulacroId, nombreSimulacro, esDemostracion = false }: {
  simulacroId: string;
  nombreSimulacro: string;
  esDemostracion?: boolean;
}) {
  const { solicitar } = usarSesion();
  const [cargando, ocupar] = useState(false);
  const [error, fallar] = useState('');

  async function descargarPdf() {
    if (cargando || !simulacroId) return;
    ocupar(true);
    fallar('');
    try {
      const blob = await solicitar<Blob>(
        `/api/v1/resultados/simulacros/${encodeURIComponent(simulacroId)}/solucionario/pdf`,
        { formato: 'archivo', mensajeConflictoSeguro: true, mensajeNoEncontradoSeguro: true },
      );
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `solucionario-${simulacroId.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (causa) {
      fallar(textoFallo(causa));
    } finally {
      ocupar(false);
    }
  }

  return <section className="panel-acceso grid gap-3" aria-label="Solucionario del simulacro">
    <div>
      <h2 className="text-xl font-bold">Solucionario</h2>
      <p className="text-sm text-slate-700">Simulacro: <strong>{nombreSimulacro || simulacroId}</strong></p>
      {esDemostracion && <p role="status" className="mt-2 inline-flex w-fit rounded-md border border-amber-300 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-950">DEMOSTRACIÓN · No corresponde a una evaluación real</p>}
    </div>
    <p className="text-sm text-slate-600">La descarga está sujeta al cierre global y a la autorización del servidor.</p>
    <Boton type="button" className="boton-secundario w-fit" disabled={cargando || !simulacroId} onClick={() => void descargarPdf()}>
      {cargando ? 'Preparando PDF…' : 'Descargar solucionario PDF'}
    </Boton>
    {cargando && <Estado tipo="carga">Solicitando el solucionario autorizado…</Estado>}
    {error && <Estado tipo="error">{error}</Estado>}
  </section>;
}
