export type ElementoVisualPregunta =
  | { tipo: 'formula' | 'diagrama-textual'; texto: string }
  | { tipo: 'tabla'; filas: string[][] }
  | { tipo: 'imagen' | 'diagrama'; mime: 'image/png' | 'image/jpeg'; datos: string; textoAlternativo: string };
export interface VisualesPregunta { enunciado?: ElementoVisualPregunta[]; alternativas?: Partial<Record<'A' | 'B' | 'C' | 'D' | 'E', ElementoVisualPregunta[]>> }

export function ElementosVisuales({ elementos = [] }: { elementos?: ElementoVisualPregunta[] }) {
  if (!elementos.length) return null;
  return <div className="my-2 grid gap-2" aria-label="Contenido visual validado">
    {elementos.map((elemento, indice) => {
      if (elemento.tipo === 'formula' || elemento.tipo === 'diagrama-textual') {
        return <p key={indice} className="overflow-x-auto rounded border border-slate-200 bg-slate-50 px-3 py-2 font-mono" aria-label={elemento.tipo === 'formula' ? 'Fórmula' : 'Descripción del diagrama'}>{elemento.texto}</p>;
      }
      if (elemento.tipo === 'tabla') return <div key={indice} className="overflow-x-auto">
        <table className="min-w-full border-collapse text-sm"><tbody>{elemento.filas.map((fila, n) => <tr key={n}>
          {fila.map((celda, c) => <td key={c} className="border border-slate-300 px-2 py-1">{celda}</td>)}
        </tr>)}</tbody></table>
      </div>;
      if ('mime' in elemento) return <img key={indice} className="max-h-64 max-w-full object-contain" src={`data:${elemento.mime};base64,${elemento.datos}`}
        alt={elemento.textoAlternativo} loading="lazy" />;
      return null;
    })}
  </div>;
}

export function VisualesAlternativas({ visuales, letra }: { visuales?: VisualesPregunta; letra: 'A' | 'B' | 'C' | 'D' | 'E' }) {
  return <ElementosVisuales elementos={visuales?.alternativas?.[letra]} />;
}
